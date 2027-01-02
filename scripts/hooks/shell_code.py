"""Separa una orden en los trozos de código que el shell ejecutaría. Heurística, no un analizador de bash.

Sirve para no confundir `$(orden)` con 'texto que nombra `orden`'. No sigue variables ni scripts externos.
"""
import os
import re
import shlex

SHELLS = ('bash', 'sh', 'zsh', 'dash', 'ksh', 'fish', 'csh', 'tcsh')
SHELL_RE = re.compile(r'(?:^|[\s;&|/])(?:%s)(?=$|[\s;&|<])' % '|'.join(SHELLS))
HEREDOC_RE = re.compile(r'<<(-?)[ \t]*(?:\'([^\'\n]+)\'|"([^"\n]+)"|(\\?)([A-Za-z_][\w.-]*))')
QUOTED_RE = re.compile(r"'[^']*'")
ANSI_RE = re.compile(r"'(?:\\.|[^'\\])*'", re.S)
MARK = '$()'  # deja constancia de que ahí había una sustitución


def for_shell(line):
    """¿Algún heredoc de la línea va a un shell, directo o por una tubería? Nombrarlo entre comillas no cuenta."""
    bare = re.sub(r"'[^']*'|\"[^\"]*\"", '', line)
    return any('<< EOF' in part and SHELL_RE.search(part) for part in re.split(r';|&&|\|\|', bare))


def split(text):
    """El texto sin comentarios ni grupos, y aparte el interior de `(…)`, `$(…)`, `` `…` `` y heredocs ejecutables."""
    chunks = []

    def heredoc(match, start, receiver):
        strip, single, double, slash, word = match.groups()
        delimiter = single or double or word
        body, i = [], start
        while i < len(text):
            end = text.find('\n', i)
            end = len(text) if end < 0 else end
            line = text[i:end].lstrip('\t') if strip else text[i:end]
            i = end + 1
            if line == delimiter:
                break
            body.append(line)
        content = '\n'.join(body)
        if for_shell(receiver):
            chunks.extend(split(content))
        elif not (single or double or slash):  # sin comillas en el delimitador, el shell expande el cuerpo
            chunks.extend(split('"' + content.replace('\\"', '').replace('"', '') + '"'))
        return i

    def group(i, close):
        out, double, pending = [], False, []
        while i < len(text):
            char = text[i]
            if char == '\\':
                if text[i + 1:i + 2] != '\n':
                    out.append(text[i:i + 2])
                i += 2
            elif char == close and (close == '`' or not double):
                i += 1
                break
            elif text.startswith('$(', i):
                i = group(i + 2, ')')
                out.append(MARK)
            elif char == '`':
                i = group(i + 1, '`')
                out.append(MARK)
            elif char == '"':
                double = not double
                out.append(char)
                i += 1
            elif double:
                out.append(char)
                i += 1
            elif char == "'":
                ansi = bool(out) and out[-1] == '$'
                match = (ANSI_RE if ansi else QUOTED_RE).match(text, i)
                if match is None:
                    out.append(text[i:])
                    i = len(text)
                    break
                if ansi:
                    out[-1] = shlex.quote(re.sub(r'\\(.)', r'\1', match.group()[1:-1]))
                else:
                    out.append(match.group())
                i = match.end()
            elif char == '(':
                i = group(i + 1, ')')
                out.append(MARK if out and out[-1] in '<>' else ' ; ')
            elif char == ')':
                out.append(' ; ')
                i += 1
            elif char == '#' and (i == 0 or text[i - 1] in ' \t\n;&|()'):
                end = text.find('\n', i)
                i = len(text) if end < 0 else end
            elif text.startswith('<<<', i):
                out.append('<<<')
                i += 3
            elif char == '<' and HEREDOC_RE.match(text, i):
                match = HEREDOC_RE.match(text, i)
                pending.append(match)
                out.append('<< EOF')
                i = match.end()
            elif char == '\n' and pending:
                line = ''.join(out).rsplit('\n', 1)[-1]
                i += 1
                for match in pending:
                    i = heredoc(match, i, line)
                pending = []
                out.append('\n')
            else:
                out.append(char)
                i += 1
        chunks.append(''.join(out))
        return i

    group(0, None)
    return chunks


def nested(tokens):
    """Código que una orden ya separada pasa a otro shell: `bash -c '…'`, `eval '…'` y `bash <<< '…'`."""
    for i, token in enumerate(tokens):
        name = os.path.basename(token)
        if name != 'eval' and name not in SHELLS:
            continue
        rest = tokens[i + 1:]
        if name == 'eval':
            yield ' '.join(rest)
            return  # lo demás ya va dentro
        if any(re.fullmatch(r'-\w*c\w*', word) for word in rest):
            yield from (word for word in rest if not word.startswith('-'))
            return
        if '<<<' in rest[:-1]:
            yield rest[rest.index('<<<') + 1]
