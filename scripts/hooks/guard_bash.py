#!/usr/bin/env python3
"""B1–B5 y escrituras obvias: heurística local, no sandbox. Python 3.9+.

No ejecuta el comando inspeccionado. Ante error propio permite con AVISO.
El CI y ruleset siguen siendo la barrera de integración común.
"""
import json
import os
import re
import shlex
import stat
import subprocess
import sys
import time
from pathlib import Path

from corpus_check import verify_corpus
from guard_paths import warn
import guard_edit
import guard_merge

AI_RE = re.compile(r'co-authored-by\s*:.*(?:claude|codex|openai|chatgpt|copilot|gemini|cursor|\bbot\b)|generated\s+with|noreply@anthropic\.com', re.I)
MSG_B1 = 'B1: co-autoría de IA detectada; reescriba el mensaje sin atribución automática.'
MSG_B2 = 'B2: main solo recibe cambios por PR con rebase-and-merge.'
MSG_B3 = 'B3: el corpus tiene fallos; ejecute verify_corpus.py antes del commit.\n{tail}'
MSG_B4 = 'B4: correo fuera de la organización; use git config user.email <tu>@liboxapp.com.'
MSG_B5 = ('B5: un agente solo integra con `gh pr merge <n> --rebase --match-head-commit <sha>`, sin nada más '
          'en la orden, y si Diego lo activó (LIBOX_AGENTE_INTEGRA). No aprueba PR ni borra o renombra la '
          'etiqueta espera-a-diego. Si no procede, deje el PR listo y avísele.')
MSG_B5_PR = 'B5: este PR lo integra Diego: {reason}. Déjelo listo y avísele.'
ORG_DOMAIN = '@liboxapp.com'
CANON_PREFIX = 'docs/linea-base/'
CANON_FILES = {'verify_corpus.py'}
Ctx = dict


def segments(command):
    lexer = shlex.shlex(command, posix=True, punctuation_chars=';&|<>\n')
    lexer.whitespace = ' \t\r'
    lexer.whitespace_split = True
    lexer.commenters = '#'
    current = []
    for token in lexer:
        if re.fullmatch(r'[;&|\n]+', token):
            if current:
                yield current
            current = []
        else:
            current.append(token)
    if current:
        yield current


def git_command(tokens, root):
    """Devuelve verbo, args, cwd y config inline; no interpreta expansiones."""
    try:
        start = next(i for i, t in enumerate(tokens) if os.path.basename(t) == 'git')
    except StopIteration:
        return None
    options = {}
    i = start + 1
    while i < len(tokens):
        t = tokens[i]
        if t in ('-C', '-c', '--git-dir', '--work-tree'):
            value = tokens[i + 1]
            if t == '-C':
                root = os.path.abspath(os.path.join(root, value))
            elif t == '-c':
                k, _, v = value.partition('='); options[k] = v
            else:
                options['unsupported'] = True
            i += 2
        elif t.startswith('-c') and len(t) > 2:
            k, _, v = t[2:].partition('='); options[k] = v; i += 1
        elif t.startswith('-C') and len(t) > 2:
            root = os.path.abspath(os.path.join(root, t[2:])); i += 1
        elif t.startswith('--git-dir=') or t.startswith('--work-tree=') or t.startswith('--config-env'):
            options['unsupported'] = True; i += 1
        elif t.startswith('-'):
            i += 1
        else:
            return t, tokens[i + 1:], root, options, tokens[:start]
    return None


def values(args, long_name, short_name=None):
    for i, token in enumerate(args):
        if token == '--':
            break
        if token == long_name or token == short_name:
            yield args[i + 1]
        elif token.startswith(long_name + '='):
            yield token.split('=', 1)[1]
        elif short_name and token.startswith(short_name) and len(token) > len(short_name):
            yield token[len(short_name):]


def has_pathspec(args):
    """Detecta operandos sin confundir el texto de -m/-F con rutas."""
    takes_value = {'-m', '--message', '-F', '--file', '-C', '--reuse-message',
                   '-c', '--reedit-message', '--author', '--date', '--trailer',
                   '-t', '--template', '--cleanup', '--fixup', '--squash',
                   '--pathspec-from-file'}
    i = 0
    while i < len(args):
        arg = args[i]
        if arg == '--' or arg.startswith('--pathspec-from-file='):
            return True
        if arg == '--pathspec-from-file':
            return True
        if arg in takes_value:
            i += 2
            continue
        if not arg.startswith('-'):
            return True
        i += 1
    return False


def message_file(root, name):
    if name == '-':
        raise ValueError('stdin no verificable')
    path = Path(root) / name
    info = path.stat()
    if not stat.S_ISREG(info.st_mode) or info.st_size > 65536:
        raise ValueError('mensaje no regular o demasiado grande')
    return path.read_text(encoding='utf-8')


INTERPRETERS = ('python', 'node', 'ruby', 'perl')
WRITE_CALL_RE = re.compile(r'open\(|write|unlink|remove|rename')
SHELL_WRITE = 'Escritura shell detectada (heurística): '
GIT_WRITE = 'Escritura git detectada (heurística): '


def interpreter_targets(code):
    """Intérpretes: solo literales visibles. No pretende analizar código arbitrario."""
    if WRITE_CALL_RE.search(code):
        return re.findall(r'[\'\"]([^\'\"]+)[\'\"]', code)
    return []


def path_denial(targets, root, env, label):
    for path in targets:
        if not path or path.startswith('&') or path == '/dev/null':
            continue
        kind, reason = guard_edit.decide({'file_path': path}, root, env)
        if kind == 'deny':
            return 'deny', label + reason
    return None


def shell_write(tokens, ctx):
    root = ctx.get('root', '/repo')
    env = ctx.get('env', {})
    targets = []
    for i, token in enumerate(tokens[:-1]):
        if token in ('>', '>>', '>|', '<>'):
            targets.append(tokens[i + 1])
    if not tokens:
        return None
    name = os.path.basename(tokens[0])
    args = [t for t in tokens[1:] if not t.startswith('-')]
    if name in ('cp', 'mv', 'install') and args:
        targets.extend(args[-2:] if name == 'mv' else args[-1:])
    elif name in ('rm', 'touch', 'mkdir', 'truncate', 'tee', 'chmod', 'chown'):
        targets.extend(args)
    elif name == 'sed' and any(t == '-i' or t.startswith('-i') for t in tokens[1:]):
        targets.extend(args[1:])
    elif name.startswith(INTERPRETERS):
        targets.extend(interpreter_targets(' '.join(tokens[1:])))
    return path_denial(targets, root, env, SHELL_WRITE)


# --- Heredocs (heurística sobre el texto; no reproduce el analizador de bash) -------------
HEREDOC_RE = re.compile(r'(?<!<)<<(-?)[ \t]*(?:\'([^\'\n]+)\'|"([^"\n]+)"|\\?([A-Za-z_][\w.-]*))')
DATA_OPTIONS = {'-c', '-m', '-e', '-E', '-p', '-r', '--eval', '--print', '--require'}


def heredocs(command):
    """Devuelve (texto previo al operador en su línea, cuerpo, cerrado) de cada heredoc."""
    lines = command.split('\n')
    result = []
    i = 0
    while i < len(lines):
        line = lines[i]
        i += 1
        for match in HEREDOC_RE.finditer(line):
            strip = match.group(1) == '-'
            delimiter = match.group(2) or match.group(3) or match.group(4)
            body, closed = [], False
            while i < len(lines):
                current = lines[i].lstrip('\t') if strip else lines[i]
                i += 1
                if current == delimiter:
                    closed = True
                    break
                body.append(current)
            result.append((line[:match.start()], '\n'.join(body), closed))
    return result


def interpreter_words(prefix):
    """Palabras de la orden simple que recibe el heredoc, si es un intérprete; si no, None."""
    simple = re.split(r'[;&|(]', prefix)[-1]
    words = simple.split()
    while words and (words[0] in ('env', 'exec', 'time', 'command') or re.match(r'^\w+=', words[0])):
        words = words[1:]
    if words and os.path.basename(words[0]).startswith(INTERPRETERS):
        return words
    return None


def interpreter_heredoc_denial(command, ctx):
    """El cuerpo de `python3 - <<EOF` (y node, ruby, perl) es código: se inspecciona como -c."""
    for prefix, body, _closed in heredocs(command):
        words = interpreter_words(prefix)
        if words is None:
            continue
        args = words[1:]
        # Con -c/-e/-m o un script, el heredoc es entrada de datos, no código.
        if all(a.startswith('-') for a in args) and not any(a in DATA_OPTIONS for a in args):
            denial = path_denial(interpreter_targets(body), ctx.get('root', '/repo'),
                                 ctx.get('env', {}), SHELL_WRITE)
            if denial:
                return denial
    return None


# --- Respaldo ante error de análisis -------------------------------------------------------
REDIRECT_RE = re.compile(r'(?:^|[^<>&\d])\d*(?:>>|>\||&>>|&>|<>|>)[ \t]*([^\s;&|<>()]+)')
TEE_RE = re.compile(r'\btee\b([^;&|<>\n]*)')
GIT_WRITE_RE = re.compile(r'\bgit\b.*\b(?:commit|push)\b')
MSG_UNPARSED_GIT = ('B1–B4: orden git con comillas sin cerrar; no verificable. '
                    'Corrija las comillas o separe la orden.')


def fallback_segments(command):
    """Si el conjunto no se analiza (comillas sin cerrar), analiza línea a línea.

    Devuelve los segmentos de las líneas analizables y las líneas que no lo son.
    """
    parsed, unparsed = [], []
    for line in command.split('\n'):
        try:
            parsed.extend(segments(line))
        except ValueError:
            unparsed.append(line)
    return parsed, unparsed


def regex_denial(line, ctx):
    """Exploración por expresiones regulares de una línea no analizable: solo lo evidente."""
    if GIT_WRITE_RE.search(line):
        return 'deny', MSG_UNPARSED_GIT
    if GH_TEXT_RE.search(line):
        return 'deny', MSG_B5
    targets = [t.strip('\'"') for t in REDIRECT_RE.findall(line)]
    for match in TEE_RE.finditer(line):
        targets.extend(w.strip('\'"') for w in match.group(1).split() if not w.startswith('-'))
    return path_denial(targets, ctx.get('root', '/repo'), ctx.get('env', {}), SHELL_WRITE)


# --- git checkout / restore / apply --------------------------------------------------------
# Solo se decide lo visible en la orden. No se cubren: --pathspec-from-file, parches por
# stdin (`git apply` sin archivo, `git am`), alias de git ni rutas con expansiones del shell.
APPLY_READ_ONLY = ('--check', '--stat', '--numstat', '--summary')
APPLY_VALUES = {'-p', '-C', '--directory', '--exclude', '--include', '--whitespace'}
PATCH_PATH_RE = re.compile(r'^(?:diff --git a/(\S+) b/(\S+)|(?:\+\+\+|---) (?:[ab]/)?(\S+)'
                           r'|(?:rename|copy) (?:from|to) (.+))$', re.M)


def toplevel(root):
    for parent in [Path(root)] + list(Path(root).parents):
        if (parent / '.git').exists():
            return str(parent)
    return root


def positional(args, takes_value):
    result, i = [], 0
    while i < len(args):
        if args[i] == '--':
            return result + args[i + 1:]
        if args[i] in takes_value:
            i += 2
            continue
        if not args[i].startswith('-'):
            result.append(args[i])
        i += 1
    return result


def patch_targets(name, root):
    path = Path(root) / name
    try:
        info = path.stat()
        if not stat.S_ISREG(info.st_mode) or info.st_size > 1048576:
            raise ValueError('parche no regular o demasiado grande')
        text = path.read_text(encoding='utf-8', errors='replace')
    except (OSError, ValueError):
        # Parche inexistente o ilegible: git apply fallaría o no es decidible desde el texto.
        return []
    return [p for groups in PATCH_PATH_RE.findall(text) for p in groups if p and p != '/dev/null']


def git_write_targets(verb, args, root):
    """Rutas del árbol de trabajo que la orden git sobrescribe, y la raíz a la que son relativas."""
    if verb == 'checkout':
        if any(a in ('-b', '-B', '--orphan') for a in args):
            return [], root
        if '--' in args:
            return args[args.index('--') + 1:], root
        return positional(args, set())[1:], root  # el primer operando es la referencia
    if verb == 'restore':
        source = list(values(args, '--source', '-s'))
        staged_only = (any(a in ('--staged', '-S') for a in args)
                       and not any(a in ('--worktree', '-W') for a in args))
        if staged_only and not source:
            return [], root  # solo saca del índice
        return positional(args, {'--source', '-s'}), root
    if verb == 'apply':
        if any(a in APPLY_READ_ONLY for a in args) and '--apply' not in args:
            return [], root
        top = toplevel(root)
        directory = next(values(args, '--directory'), '')
        targets = []
        for name in positional(args, APPLY_VALUES):
            targets.extend(os.path.join(directory, p) for p in patch_targets(name, root))
        return targets, top  # las rutas de un parche son relativas a la raíz del repositorio
    return [], root


# --- B5: integrar o aprobar PR -------------------------------------------------------------
GH_API_MERGE_RE = re.compile(r'/pulls/[^/\s]+/merge\b|mergePullRequest|enablePullRequestAutoMerge')
GH_API_APPROVE_RE = re.compile(r'APPROVE\b')
GH_TEXT_RE = re.compile(r'\bgh\s+(?:pr\s+merge\b|pr\s+review\b.*(?:--approve\b|\s-a\b)|api\b.*'
                        r'(?:/pulls/[^/\s]+/merge\b|mergePullRequest|enablePullRequestAutoMerge'
                        r'|/reviews\b.*APPROVE\b))')


def gh_denial(tokens):
    """`gh pr merge`, `gh pr review --approve`, `gh api` de merge o aprobación y cambiar la etiqueta de B5."""
    try:
        start = next(i for i, t in enumerate(tokens) if os.path.basename(t) == 'gh')
    except StopIteration:
        return None
    words = tokens[start + 1:]
    if words[:1] == ['pr'] and words[1:2] in (['-R'], ['--repo']):
        words = words[:1] + words[3:]
    if words[:2] == ['pr', 'merge']:
        return 'deny', MSG_B5
    if words[:2] == ['pr', 'review'] and any(w in ('--approve', '-a') for w in words[2:]):
        return 'deny', MSG_B5
    if words[:2] in (['label', 'edit'], ['label', 'delete']) and guard_merge.LABEL in map(str.casefold, words[2:]):
        return 'deny', MSG_B5
    if words[:1] == ['api']:
        text = ' '.join(words[1:])
        if GH_API_MERGE_RE.search(text) or ('/reviews' in text and GH_API_APPROVE_RE.search(text)):
            return 'deny', MSG_B5
    return None


def check_segments(parsed_segments, ctx):
    chained = False
    for tokens in parsed_segments:
        denial = shell_write(tokens, ctx) or gh_denial(tokens)
        if denial:
            return denial
        parsed = git_command(tokens, ctx.get('root', os.getcwd()))
        if not parsed:
            continue
        verb, args, root, options, prefix = parsed
        if verb in ('checkout', 'restore', 'apply'):
            targets, base = git_write_targets(verb, args, root)
            denial = path_denial(targets, base, ctx.get('env', {}), GIT_WRITE)
            if denial:
                return denial
            continue
        if verb == 'add':
            chained = True
        if verb not in ('commit', 'push'):
            continue
        if options.get('unsupported'):
            return 'deny', 'Opciones de repositorio/configuración no verificables; use git -C y configuración explícita.'
        effective = ctx.get('context_at', lambda _root: ctx)(root)
        if verb == 'push':
            if any(t in ('--all', '--mirror') for t in args):
                return 'deny', MSG_B2
            for arg in args:
                dest = arg.lstrip('+').split(':')[-1]
                if dest in ('main', 'refs/heads/main'):
                    return 'deny', MSG_B2
            # Push sin refspec depende de push.default/remoto: denegar main actual.
            if len([a for a in args if not a.startswith('-')]) < 2:
                branch = effective.get('branch', lambda: '')()
                if branch == 'main':
                    return 'deny', MSG_B2
            continue
        if AI_RE.search(' '.join(args)):
            return 'deny', MSG_B1
        for filename in values(args, '--file', '-F'):
            try:
                content = message_file(root, filename)
            except (ValueError, OSError, UnicodeError):
                return 'deny', 'B1: no se puede comprobar el archivo del mensaje; use -m o un archivo regular.'
            if AI_RE.search(content):
                return 'deny', MSG_B1
        for ref in list(values(args, '--reuse-message', '-C')) + list(values(args, '--reedit-message', '-c')):
            if not re.fullmatch(r'[A-Za-z0-9_./~^{}-]+', ref) or ref.startswith('-'):
                return 'deny', 'B1: referencia de mensaje no verificable.'
            reader = effective.get('commit_message')
            if reader is None or AI_RE.search(reader(ref)):
                return 'deny', MSG_B1
        email = (effective['user_email']() or '').strip()
        if 'user.email' in options:
            email = options['user.email']
        author_email = effective.get('author_email', lambda: None)()
        if author_email is not None:
            email = author_email.strip()
        if 'author.email' in options:
            email = options['author.email']
        environment = dict(ctx.get('env', {}))
        for item in prefix:
            key, sep, value = item.partition('=')
            if sep:
                environment[key] = value
        email = environment.get('GIT_AUTHOR_EMAIL', email)
        for author in values(args, '--author'):
            match = re.search(r'<([^<>]+)>', author)
            email = match.group(1) if match else ''
        if not email.casefold().endswith(ORG_DOMAIN):
            return 'deny', MSG_B4
        files = set(effective['staged_files']())
        # Une cambios rastreados y no rastreados ante add/commit -a/pathspec.
        if chained or has_pathspec(args) or any(a in ('--all', '--include', '--only', '--') or re.match(r'^-[^-]*a', a) for a in args):
            files |= set(effective['changed_files']())
        files |= {a for a in args if a.startswith(CANON_PREFIX) or a in CANON_FILES}
        if any(f.startswith(CANON_PREFIX) or f in CANON_FILES for f in files):
            ok, tail = effective['verify_corpus']()
            if not ok:
                return 'deny', MSG_B3.format(tail=tail)
    return None


def decide(command: str, ctx: Ctx):
    merge = guard_merge.verdict(command, ctx.get('env', {}))
    if merge is not None:
        allowed, reason = merge
        return ('allow', '') if allowed else ('deny', MSG_B5_PR.format(reason=reason))
    try:
        try:
            parsed, unparsed = list(segments(command)), []
        except ValueError:
            # Comillas sin cerrar (p. ej. en el cuerpo de un heredoc): no permitir en abierto.
            parsed, unparsed = fallback_segments(command)
        for line in unparsed:
            denial = regex_denial(line, ctx)
            if denial:
                return denial
        denial = interpreter_heredoc_denial(command, ctx) or check_segments(parsed, ctx)
        if denial:
            return denial
        return 'allow', ''
    except Exception:
        warn('guard_bash')
        return 'allow', ''


def main():
    try:
        payload = json.load(sys.stdin)
        command = (payload.get('tool_input') or {}).get('command') or ''
        root = payload.get('cwd') or os.environ.get('CLAUDE_PROJECT_DIR') or os.getcwd()
        deadline = time.monotonic() + 35

        def context_at(where):
            def git(*args, optional=False):
                remaining = deadline - time.monotonic()
                if remaining <= 0:
                    raise TimeoutError()
                r = subprocess.run(['git', '-C', where, *args], capture_output=True,
                                   timeout=min(3, remaining))
                if optional and r.returncode == 1:
                    return None
                r.check_returncode()
                return r.stdout.decode('utf-8', errors='surrogateescape')
            def verify():
                repository = git('rev-parse', '--show-toplevel').strip()
                remaining = deadline - time.monotonic()
                if remaining <= 0:
                    raise TimeoutError()
                return verify_corpus(repository, timeout=min(20, remaining))
            return {'root': where, 'env': dict(os.environ), 'context_at': context_at,
                    'staged_files': lambda: git('diff', '--cached', '--name-only', '-z').split('\0'),
                    'changed_files': lambda: git('ls-files', '--full-name', '-m', '-o', '--exclude-standard', '-z').split('\0'),
                    'user_email': lambda: (git('config', 'user.email', optional=True) or '').strip(),
                    'author_email': lambda: git('config', '--get', 'author.email', optional=True),
                    'branch': lambda: git('branch', '--show-current').strip(),
                    'commit_message': lambda ref: git('show', '-s', '--format=%B', ref),
                    'verify_corpus': verify}
        kind, reason = decide(command, context_at(root))
        if kind == 'deny':
            print(reason, file=sys.stderr)
            return 2
    except Exception:
        warn('guard_bash: payload o contexto')
    return 0


if __name__ == '__main__':
    sys.exit(main())
