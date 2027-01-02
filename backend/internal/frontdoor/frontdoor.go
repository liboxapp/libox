// Package frontdoor is the only part of the sandbox that the internet reaches. It asks for a
// password, says when the rest is still starting and hands everything else to the web.
package frontdoor

import (
	"crypto/sha256"
	"crypto/subtle"
	_ "embed"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/http/httputil"
	"net/netip"
	"net/url"
	"strings"
)

// HealthPath answers without the password: Render asks there whether the container is alive.
const HealthPath = "/healthz"

const minPassword = 20

//go:embed starting.html
var startingPage string

// New returns the door in front of web, which listens on this machine. ready says whether
// everything behind the door answers. The people of the fixtures have a public password, so this
// one is all there is between them and the internet.
func New(password string, web *url.URL, ready func() bool) (http.Handler, error) {
	if len(password) < minPassword {
		return nil, fmt.Errorf("the password must have at least %d characters", minPassword)
	}
	proxy := &httputil.ReverseProxy{
		// The web takes this for a visit from its own machine, where the pages with fictitious
		// people answer, and compares the origin of a form with the name that the visitor sees.
		// Rewrite has already taken out whatever the visitor said of it.
		Rewrite: func(r *httputil.ProxyRequest) {
			r.SetURL(web)
			r.Out.Header.Del("Authorization")
			r.Out.Header.Set("X-Forwarded-Host", r.In.Host)
			r.Out.Header.Set("X-Forwarded-Proto", "https")
			r.Out.Header.Set("X-Forwarded-For", visitorOf(r.In))
		},
		// Next.js closes the connections that are idle, and a form sent right then would be lost.
		Transport:      &http.Transport{DisableKeepAlives: true},
		ModifyResponse: keepItPrivate,
		ErrorHandler:   func(w http.ResponseWriter, _ *http.Request, _ error) { sayItIsStarting(w) },
	}
	expected := sha256.Sum256([]byte(password))
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Robots-Tag", "noindex, nofollow")
		if r.URL.Path == HealthPath {
			_, _ = io.WriteString(w, "ok")
			return
		}
		// Any name will do: the password is the key.
		_, given, _ := r.BasicAuth()
		actual := sha256.Sum256([]byte(given))
		switch {
		case subtle.ConstantTimeCompare(actual[:], expected[:]) != 1:
			askForThePassword(w)
		case !ready():
			sayItIsStarting(w)
		default:
			proxy.ServeHTTP(w, r)
		}
	}), nil
}

// visitorOf gives the network address of who asks. Cloudflare, which is in front of every service of
// Render, writes it in CF-Connecting-IP over whatever the visitor sent. X-Forwarded-For does not serve:
// there it only adds to what came.
func visitorOf(r *http.Request) string {
	if address, err := netip.ParseAddr(r.Header.Get("CF-Connecting-IP")); err == nil {
		return address.String()
	}
	host, _, _ := net.SplitHostPort(r.RemoteAddr)
	return host
}

// keepItPrivate takes out what lets a cache on the way keep an answer that needed a password, and
// give it to whoever asks next (RFC 9111, section 3.5). The browser of the visitor can still keep it.
func keepItPrivate(response *http.Response) error {
	kept := []string{"private"}
	for directive := range strings.SplitSeq(response.Header.Get("Cache-Control"), ",") {
		directive = strings.TrimSpace(directive)
		if directive != "" && directive != "private" && directive != "public" && !strings.HasPrefix(directive, "s-maxage") {
			kept = append(kept, directive)
		}
	}
	response.Header.Set("Cache-Control", strings.Join(kept, ", "))
	return nil
}

func askForThePassword(w http.ResponseWriter) {
	w.Header().Set("WWW-Authenticate", `Basic realm="Libox", charset="UTF-8"`)
	w.Header().Set("Cache-Control", "no-store")
	http.Error(w, "Entorno de pruebas de Libox: hace falta la clave.", http.StatusUnauthorized)
}

func sayItIsStarting(w http.ResponseWriter) {
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Retry-After", "5")
	w.WriteHeader(http.StatusServiceUnavailable)
	_, _ = io.WriteString(w, startingPage)
}
