package frontdoor

import (
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
)

const (
	password   = "a-password-that-is-long-enough"
	publicHost = "libox-pruebas.onrender.com"
)

// house is a door with a web behind it that keeps what it receives.
type house struct {
	door     http.Handler
	web      *httptest.Server
	received []*http.Request
	bodies   []string
	keepFor  string // what the web says about caches
}

func build(t *testing.T, isReady bool) *house {
	t.Helper()
	h := &house{}
	h.web = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		h.received, h.bodies = append(h.received, r), append(h.bodies, string(body))
		http.SetCookie(w, &http.Cookie{Name: "libox_access", Value: "new"})
		if h.keepFor != "" {
			w.Header().Set("Cache-Control", h.keepFor)
		}
		w.WriteHeader(http.StatusCreated)
		_, _ = io.WriteString(w, "from the web")
	}))
	t.Cleanup(h.web.Close)
	address, err := url.Parse(h.web.URL)
	if err != nil {
		t.Fatal(err)
	}
	if h.door, err = New(password, address, func() bool { return isReady }); err != nil {
		t.Fatal(err)
	}
	return h
}

func (h *house) knock(request *http.Request) *httptest.ResponseRecorder {
	request.Host = publicHost
	response := httptest.NewRecorder()
	h.door.ServeHTTP(response, request)
	return response
}

func withPassword(method, target string, body io.Reader) *http.Request {
	request := httptest.NewRequest(method, target, body)
	request.SetBasicAuth("libox", password)
	return request
}

func TestNobodyPassesWithoutThePassword(t *testing.T) {
	h := build(t, true)
	for name, prepare := range map[string]func(*http.Request){
		"nothing":           func(*http.Request) {},
		"another password":  func(r *http.Request) { r.SetBasicAuth("libox", password+"x") },
		"half of it":        func(r *http.Request) { r.SetBasicAuth("libox", password[:10]) },
		"an empty one":      func(r *http.Request) { r.SetBasicAuth("libox", "") },
		"it is not a name":  func(r *http.Request) { r.SetBasicAuth(password, "") },
		"another mechanism": func(r *http.Request) { r.Header.Set("Authorization", "Bearer "+password) },
	} {
		for _, path := range []string{"/", "/ingresar", "/_next/static/chunks/main.js", "/healthz/x", "//healthz"} {
			request := httptest.NewRequest("GET", "http://x"+path, nil)
			prepare(request)
			response := h.knock(request)
			if response.Code != http.StatusUnauthorized || !strings.HasPrefix(response.Header().Get("WWW-Authenticate"), "Basic ") {
				t.Errorf("%s, %s: %d, %q", name, path, response.Code, response.Header().Get("WWW-Authenticate"))
			}
		}
	}
	if len(h.received) != 0 {
		t.Errorf("the web received %d requests", len(h.received))
	}
}

func TestTheWebReceivesWhatWasAsked(t *testing.T) {
	h := build(t, true)
	request := withPassword("POST", "/organizadores/c1?sorteos=2", strings.NewReader("name=Rosa"))
	request.Header.Set("Cookie", "libox_access=old")
	request.Header.Set("Origin", "https://"+publicHost)

	response := h.knock(request)

	if response.Code != http.StatusCreated || response.Body.String() != "from the web" ||
		response.Header().Get("Set-Cookie") != "libox_access=new" {
		t.Errorf("the visitor got %d, %q, %v", response.Code, response.Body, response.Header())
	}
	if len(h.received) != 1 {
		t.Fatalf("the web received %d requests", len(h.received))
	}
	got := h.received[0]
	if got.Method != "POST" || got.RequestURI != "/organizadores/c1?sorteos=2" || h.bodies[0] != "name=Rosa" ||
		got.Header.Get("Cookie") != "libox_access=old" || got.Header.Get("Origin") != "https://"+publicHost {
		t.Errorf("the web received %s %s, %q, %v", got.Method, got.RequestURI, h.bodies[0], got.Header)
	}
}

// The pages with fictitious people only answer to localhost, and Next.js compares the origin of a
// form with the name that the visitor sees.
func TestTheWebIsAskedAsLocalhostAndToldThePublicName(t *testing.T) {
	h := build(t, true)
	request := withPassword("GET", "/", nil)
	request.Header.Set("X-Forwarded-Host", "evil.example")
	request.Header.Set("X-Forwarded-Proto", "http")
	request.Header.Set("Forwarded", "host=evil.example")

	h.knock(request)

	if len(h.received) != 1 {
		t.Fatalf("the web received %d requests", len(h.received))
	}
	got := h.received[0]
	if "http://"+got.Host != h.web.URL {
		t.Errorf("asked as %q", got.Host)
	}
	if got.Header.Get("X-Forwarded-Host") != publicHost || got.Header.Get("X-Forwarded-Proto") != "https" || got.Header.Get("Forwarded") != "" {
		t.Errorf("told %v", got.Header)
	}
	if got.Header.Get("Authorization") != "" {
		t.Error("the web received the password")
	}
}

// Whoever signs up leaves the address, and X-Forwarded-For brings what the visitor wants.
func TestTheWebIsToldTheAddressThatTheVisitorCannotChoose(t *testing.T) {
	for name, c := range map[string]struct{ cloudflare, want string }{
		"behind Cloudflare": {"203.0.113.7", "203.0.113.7"},
		"by IPv6":           {"2001:DB8::7", "2001:db8::7"},
		"on its own":        {"", "192.0.2.1"}, // the one of httptest
		"what is not one":   {"203.0.113.7, 10.0.0.1", "192.0.2.1"},
	} {
		h := build(t, true)
		request := withPassword("GET", "/", nil)
		request.Header.Set("X-Forwarded-For", "198.51.100.9")
		if c.cloudflare != "" {
			request.Header.Set("CF-Connecting-IP", c.cloudflare)
		}
		h.knock(request)
		if len(h.received) != 1 {
			t.Fatalf("%s: the web received %d requests", name, len(h.received))
		}
		if got := h.received[0].Header.Values("X-Forwarded-For"); len(got) != 1 || got[0] != c.want {
			t.Errorf("%s: the web was told %q, want %q", name, got, c.want)
		}
	}
}

func TestItSaysThatItIsStarting(t *testing.T) {
	starting := build(t, false)
	stopped := build(t, true)
	stopped.web.Close()
	for name, h := range map[string]*house{"not ready": starting, "the web does not answer": stopped} {
		response := h.knock(withPassword("GET", "/", nil))
		if response.Code != http.StatusServiceUnavailable || response.Header().Get("Retry-After") == "" ||
			response.Header().Get("Cache-Control") != "no-store" ||
			!strings.HasPrefix(response.Header().Get("Content-Type"), "text/html") {
			t.Errorf("%s: %d, %v", name, response.Code, response.Header())
		}
		for _, says := range []string{`lang="es-PE"`, `http-equiv="refresh"`, "Libox está arrancando", "Supabase"} {
			if !strings.Contains(response.Body.String(), says) {
				t.Errorf("%s: the page does not say %q", name, says)
			}
		}
		if len(h.received) != 0 {
			t.Errorf("%s: the web received it", name)
		}
		if response := h.knock(httptest.NewRequest("GET", "/", nil)); response.Code != http.StatusUnauthorized {
			t.Errorf("%s: %d without the password", name, response.Code)
		}
	}
}

// Render takes out of service, and starts again, a container that does not answer here.
func TestItIsAliveBeforeTheRestIsReady(t *testing.T) {
	for _, isReady := range []bool{false, true} {
		h := build(t, isReady)
		response := h.knock(httptest.NewRequest("GET", "/healthz", nil))
		if response.Code != http.StatusOK || len(h.received) != 0 {
			t.Errorf("ready %t: %d, and the web received %d", isReady, response.Code, len(h.received))
		}
	}
}

func TestNoSearchEngineKeepsAnything(t *testing.T) {
	for name, response := range map[string]*httptest.ResponseRecorder{
		"without the password": build(t, true).knock(httptest.NewRequest("GET", "/", nil)),
		"the web":              build(t, true).knock(withPassword("GET", "/", nil)),
		"starting":             build(t, false).knock(withPassword("GET", "/", nil)),
		"alive":                build(t, true).knock(httptest.NewRequest("GET", "/healthz", nil)),
	} {
		if response.Header().Get("X-Robots-Tag") != "noindex, nofollow" {
			t.Errorf("%s: %q", name, response.Header().Get("X-Robots-Tag"))
		}
	}
}

// Between the door and the visitor there is a cache that is not ours, and a stranger may ask it for
// what somebody else got with the password.
func TestNoCacheOnTheWayKeepsWhatThePasswordOpened(t *testing.T) {
	h := build(t, true)
	for said, want := range map[string]string{
		"public, max-age=31536000, immutable": "private, max-age=31536000, immutable",
		"public, max-age=0, must-revalidate":  "private, max-age=0, must-revalidate",
		"s-maxage=31536000":                   "private",
		"private, no-cache, no-store":         "private, no-cache, no-store",
		"":                                    "private",
	} {
		h.keepFor = said
		if got := h.knock(withPassword("GET", "/", nil)).Header().Get("Cache-Control"); got != want {
			t.Errorf("%q became %q, not %q", said, got, want)
		}
	}
}

func TestAPasswordThatCanBeGuessedIsRefused(t *testing.T) {
	for _, short := range []string{"", "libox", strings.Repeat("x", 19)} {
		if _, err := New(short, &url.URL{Scheme: "http", Host: "127.0.0.1:3000"}, func() bool { return true }); err == nil {
			t.Errorf("%q accepted", short)
		}
	}
	if _, err := New(strings.Repeat("x", 20), &url.URL{Scheme: "http", Host: "127.0.0.1:3000"}, func() bool { return true }); err != nil {
		t.Errorf("twenty characters: %v", err)
	}
}
