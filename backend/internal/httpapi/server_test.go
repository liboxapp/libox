package httpapi

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"reflect"
	"regexp"
	"strings"
	"testing"

	"github.com/liboxapp/libox/backend/internal/clients"
	"github.com/liboxapp/libox/backend/internal/localenv"
	"github.com/liboxapp/libox/backend/internal/store"
)

const (
	ownerID   = "a1000000-0000-4000-8000-000000000001"
	staffID   = "a1000000-0000-4000-8000-000000000003"
	clientID  = "c1000000-0000-4000-8000-000000000001"
	kybID     = "d1000000-0000-4000-8000-000000000001"
	traceID   = "e1000000-0000-4000-8000-000000000001"
	clientURL = "/api/v2/clients/" + clientID
)

var uuidV4 = regexp.MustCompile(`^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$`)

// call is one use of the service: its method, who acted and the rest of the arguments.
type call struct {
	method string
	actor  clients.Actor
	args   []string
}

// fakeService records its calls and answers with err, or else with fixed data.
type fakeService struct {
	calls     []call
	err       error
	panics    any
	clients   []clients.Client
	kybStatus *string
	verified  bool
}

func (f *fakeService) record(method string, actor clients.Actor, args ...string) error {
	f.calls = append(f.calls, call{method, actor, args})
	if f.panics != nil {
		panic(f.panics)
	}
	return f.err
}

func (f *fakeService) client() clients.Client {
	return clients.Client{ID: clientID, DisplayName: "Sorteos Rosa", Kind: "NATURAL", Market: "PE", Status: "PENDING_KYB", KYBStatus: f.kybStatus}
}

func (f *fakeService) List(_ context.Context, actor clients.Actor) ([]clients.Client, error) {
	return f.clients, f.record("List", actor)
}

func (f *fakeService) Get(_ context.Context, actor clients.Actor, id string) (clients.Client, error) {
	return f.client(), f.record("Get", actor, id)
}

func (f *fakeService) Create(_ context.Context, actor clients.Actor, trace, name string) (clients.Client, error) {
	return f.client(), f.record("Create", actor, trace, name)
}

func (f *fakeService) SubmitKYB(_ context.Context, actor clients.Actor, trace, id string) (clients.KYB, error) {
	return clients.KYB{ID: kybID, Status: "PENDING"}, f.record("SubmitKYB", actor, trace, id)
}

func (f *fakeService) ApproveKYB(_ context.Context, actor clients.Actor, trace, id, reason, expiresOn string) (clients.KYB, error) {
	return clients.KYB{ID: kybID, Status: "APPROVED"}, f.record("ApproveKYB", actor, trace, id, reason, expiresOn)
}

func (f *fakeService) Activate(_ context.Context, actor clients.Actor, trace, id, reason string) (string, error) {
	return "ACTIVE", f.record("Activate", actor, trace, id, reason)
}

func (f *fakeService) VerifyIdentity(_ context.Context, actor clients.Actor, trace, result string) (bool, error) {
	return f.verified, f.record("VerifyIdentity", actor, trace, result)
}

func (f *fakeService) Verified(_ context.Context, ids []string) (map[string]bool, error) {
	return map[string]bool{ownerID: true}, f.record("Verified", clients.Actor{}, ids...)
}

// testAPI is the handler over a fake service, with its log at hand.
type testAPI struct {
	auth    *fakeAuth
	signUp  *fakeSignUp
	service *fakeService
	raffles *fakeRaffles
	handler http.Handler
	log     *bytes.Buffer
}

var (
	staffSubrole = "ADMIN_COMPLIANCE"
	testFixtures = localenv.Fixtures{TestPassword: "test-password", TestCode: "123456", People: []localenv.Person{
		{ID: ownerID, Name: "Rosa Quispe", Email: "rosa@libox.test", Role: "Titular"},
		{ID: staffID, Name: "Carmen Salas", Email: "carmen@libox.test", Role: "Cumplimiento", Subrole: &staffSubrole},
	}}
)

func testLogger(api *testAPI) *slog.Logger { return slog.New(slog.NewJSONHandler(api.log, nil)) }

func newTestAPI() *testAPI {
	api := &testAPI{auth: &fakeAuth{}, signUp: &fakeSignUp{}, service: &fakeService{}, raffles: &fakeRaffles{}, log: &bytes.Buffer{}}
	api.handler = New(api.auth, api.signUp, api.service, api.raffles, testFixtures, testLogger(api))
	return api
}

// do sends a request with a fixed trace id. The fake takes the id of the actor as their token.
func (api *testAPI) do(method, path, actor, body string) *httptest.ResponseRecorder {
	request := httptest.NewRequest(method, path, strings.NewReader(body))
	request.Host = "127.0.0.1:8080"
	request.Header.Set("X-Trace-Id", traceID)
	if actor != "" {
		request.Header.Set("Authorization", "Bearer "+actor)
	}
	response := httptest.NewRecorder()
	api.handler.ServeHTTP(response, request)
	return response
}

func TestOnlyLocalhostIsAnswered(t *testing.T) {
	for host, want := range map[string]int{
		"localhost:8080": http.StatusOK, "127.0.0.1:8080": http.StatusOK, "[::1]:8080": http.StatusOK, "localhost": http.StatusOK,
		"evil.example:8080": http.StatusMisdirectedRequest, "localhost.evil.example": http.StatusMisdirectedRequest, "": http.StatusMisdirectedRequest,
	} {
		request := httptest.NewRequest("GET", "/healthz", nil)
		request.Host = host
		response := httptest.NewRecorder()
		newTestAPI().handler.ServeHTTP(response, request)
		if response.Code != want {
			t.Errorf("Host %q: status %d, want %d", host, response.Code, want)
		}
	}
}

func assertJSON(t *testing.T, response *httptest.ResponseRecorder, status int, want string) {
	t.Helper()
	if response.Code != status {
		t.Fatalf("status %d, want %d: %s", response.Code, status, response.Body)
	}
	var got, expected any
	if err := json.Unmarshal(response.Body.Bytes(), &got); err != nil {
		t.Fatalf("the body is not JSON: %q", response.Body)
	}
	if err := json.Unmarshal([]byte(want), &expected); err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(got, expected) {
		t.Errorf("body %s\nwant %s", response.Body, want)
	}
}

// assertError checks the shape every error shares and returns its message.
func assertError(t *testing.T, response *httptest.ResponseRecorder, status int, code string) string {
	t.Helper()
	var body map[string]map[string]string
	if err := json.Unmarshal(response.Body.Bytes(), &body); err != nil {
		t.Fatalf("status %d and the body is not an error: %q", response.Code, response.Body)
	}
	detail := body["error"]
	if response.Code != status || detail["code"] != code {
		t.Fatalf("got %d %s, want %d %s", response.Code, detail["code"], status, code)
	}
	if len(body) != 1 || len(detail) != 3 || detail["message"] == "" {
		t.Errorf("unexpected error shape: %s", response.Body)
	}
	if detail["trace_id"] == "" || detail["trace_id"] != response.Header().Get("X-Trace-Id") {
		t.Errorf("trace id %q, and the header says %q", detail["trace_id"], response.Header().Get("X-Trace-Id"))
	}
	return detail["message"]
}

func assertCalls(t *testing.T, service *fakeService, want ...call) {
	t.Helper()
	if len(service.calls) != len(want) || (len(want) > 0 && !reflect.DeepEqual(service.calls, want)) {
		t.Errorf("calls %+v\nwant  %+v", service.calls, want)
	}
}

var (
	owner = clients.Actor{ID: ownerID}
	staff = clients.Actor{ID: staffID, Subrole: "ADMIN_COMPLIANCE"}
)

func TestHealthzNeedsNoActor(t *testing.T) {
	api := newTestAPI()
	if response := api.do("GET", "/healthz", "", ""); response.Code != http.StatusOK {
		t.Errorf("status %d", response.Code)
	}
	assertCalls(t, api.service)
}

func TestListClients(t *testing.T) {
	api := newTestAPI()
	approved := "APPROVED"
	api.service.clients = []clients.Client{
		{ID: clientID, DisplayName: "Sorteos Rosa", Kind: "NATURAL", Market: "PE", Status: "ACTIVE", KYBStatus: &approved},
		{ID: kybID, DisplayName: "Sorteos Huamán", Kind: "NATURAL", Market: "PE", Status: "PENDING_KYB"},
	}
	assertJSON(t, api.do("GET", "/api/v2/clients", staffID, ""), http.StatusOK, `{"clients": [
		{"client_id": "`+clientID+`", "display_name": "Sorteos Rosa", "kind": "NATURAL", "market": "PE", "status": "ACTIVE", "kyb_status": "APPROVED"},
		{"client_id": "`+kybID+`", "display_name": "Sorteos Huamán", "kind": "NATURAL", "market": "PE", "status": "PENDING_KYB", "kyb_status": null}
	]}`)
	assertCalls(t, api.service, call{"List", staff, nil})
}

func TestListClientsWithoutAnyIsAnEmptyArray(t *testing.T) {
	assertJSON(t, newTestAPI().do("GET", "/api/v2/clients", ownerID, ""), http.StatusOK, `{"clients": []}`)
}

func TestGetClient(t *testing.T) {
	api := newTestAPI()
	assertJSON(t, api.do("GET", clientURL, ownerID, ""), http.StatusOK, `{"client_id": "`+clientID+`", "display_name": "Sorteos Rosa",
		"kind": "NATURAL", "market": "PE", "status": "PENDING_KYB", "kyb_status": null, "trace_id": "`+traceID+`"}`)
	assertCalls(t, api.service, call{"Get", owner, []string{clientID}})
}

func TestCreateClient(t *testing.T) {
	api := newTestAPI()
	response := api.do("POST", "/api/v2/clients", ownerID, `{"kind": "NATURAL", "display_name": "  Sorteos Rosa ", "market": "PE"}`)
	assertJSON(t, response, http.StatusCreated, `{"client_id": "`+clientID+`", "display_name": "Sorteos Rosa", "status": "PENDING_KYB", "trace_id": "`+traceID+`"}`)
	assertCalls(t, api.service, call{"Create", owner, []string{traceID, "Sorteos Rosa"}})
}

func TestCreateClientCountsTheNameInCharacters(t *testing.T) {
	api := newTestAPI()
	response := api.do("POST", "/api/v2/clients", ownerID, `{"kind": "NATURAL", "display_name": "`+strings.Repeat("ñ", 120)+`", "market": "PE"}`)
	if response.Code != http.StatusCreated {
		t.Errorf("120 characters rejected: %d %s", response.Code, response.Body)
	}
}

func TestCreateClientRejectsANameThatDoesNotReadAsWritten(t *testing.T) {
	const missing = "Escribe el nombre comercial."
	const hidden = "El nombre comercial tiene caracteres que no se admiten. Escríbelo de nuevo."
	for name, want := range map[string]string{
		"\u00ad":             missing, // soft hyphen
		"\u200b \u2060":      missing, // zero width space, word joiner
		"\u3164":             missing, // Hangul filler, a letter that is drawn blank
		"\u2800":             missing, // blank Braille pattern
		"\u0301":             missing, // an accent on nothing
		"\u202egnp.exe":      hidden,  // reads backwards
		"\u2067Sorteos":      hidden,
		"Sor\u00adteos":      hidden,
		"Sorteos\u200b":      hidden,
		"Sorteos\u2028Rosa":  hidden, // a line break that is not a control
		"Sorteos Rosa\ufe0f": hidden, // variation selectors: the name looks like another one
		"Sorteos\ufe00Rosa":  hidden,
		"Sorteos\u180bRosa":  hidden,
		"Sorteos\U000e0100":  hidden,
		"\ue000":             missing, // private use, without a drawing of its own
		"Sorteos\nRosa":      hidden,
	} {
		api := newTestAPI()
		body, _ := json.Marshal(map[string]string{"kind": "NATURAL", "display_name": name, "market": "PE"})
		message := assertError(t, api.do("POST", "/api/v2/clients", ownerID, string(body)), http.StatusBadRequest, codeInvalidRequest)
		if message != want {
			t.Errorf("%+q: %q, want %q", name, message, want)
		}
		assertCalls(t, api.service)
	}
}

func TestCreateClientAcceptsTheNamesPeopleUse(t *testing.T) {
	for _, name := range []string{
		"Rifas Ñandú & Cía.", "D'Onofrio 3000", "¡Sorteos! (Perú) S.A.C.", "Un\u0303andu", "Wiñay Kawsay", "日本", "❤️ Rifas", "7",
	} {
		api := newTestAPI()
		body, _ := json.Marshal(map[string]string{"kind": "NATURAL", "display_name": name, "market": "PE"})
		if response := api.do("POST", "/api/v2/clients", ownerID, string(body)); response.Code != http.StatusCreated {
			t.Errorf("%q rejected: %d %s", name, response.Code, response.Body)
		}
		assertCalls(t, api.service, call{"Create", owner, []string{traceID, name}})
	}
}

func TestSubmitKYB(t *testing.T) {
	api := newTestAPI()
	assertJSON(t, api.do("POST", clientURL+"/kyb", ownerID, ""), http.StatusAccepted,
		`{"verification_id": "`+kybID+`", "status": "PENDING", "trace_id": "`+traceID+`"}`)
	assertCalls(t, api.service, call{"SubmitKYB", owner, []string{traceID, clientID}})
}

func TestApproveKYB(t *testing.T) {
	api := newTestAPI()
	response := api.do("POST", clientURL+"/kyb/decisions", staffID, `{"outcome": "APPROVED", "reason": " Expediente completo ", "expires_on": "2027-12-26"}`)
	assertJSON(t, response, http.StatusCreated, `{"verification_id": "`+kybID+`", "status": "APPROVED", "trace_id": "`+traceID+`"}`)
	assertCalls(t, api.service, call{"ApproveKYB", staff, []string{traceID, clientID, "Expediente completo", "2027-12-26"}})
}

func TestApproveKYBLeavesTheRulesToTheDatabase(t *testing.T) {
	// An owner, a very short reason and a date in the past: none of them is judged here.
	api := newTestAPI()
	response := api.do("POST", clientURL+"/kyb/decisions", ownerID, `{"outcome": "APPROVED", "reason": "x", "expires_on": "2020-01-01"}`)
	if response.Code != http.StatusCreated {
		t.Fatalf("status %d: %s", response.Code, response.Body)
	}
	assertCalls(t, api.service, call{"ApproveKYB", owner, []string{traceID, clientID, "x", "2020-01-01"}})
}

func TestActivate(t *testing.T) {
	api := newTestAPI()
	response := api.do("POST", clientURL+"/activation", staffID, `{"reason": " Organizador revisado "}`)
	assertJSON(t, response, http.StatusOK, `{"client_id": "`+clientID+`", "status": "ACTIVE", "trace_id": "`+traceID+`"}`)
	assertCalls(t, api.service, call{"Activate", staff, []string{traceID, clientID, "Organizador revisado"}})
}

func TestVerifyIdentity(t *testing.T) {
	for result, verified := range map[string]string{"PASS": "true", "FAIL": "false"} {
		api := newTestAPI()
		api.service.verified = result == "PASS"
		response := api.do("POST", "/api/v2/local/identity-verifications", ownerID, `{"result": "`+result+`"}`)
		assertJSON(t, response, http.StatusOK, `{"verified": `+verified+`, "trace_id": "`+traceID+`"}`)
		assertCalls(t, api.service, call{"VerifyIdentity", owner, []string{traceID, result}})
	}
}

// The form that verifies an identity cannot say that the identity has to be verified first.
func TestANewAccountIsToldThatItCannotBeVerifiedYet(t *testing.T) {
	api := newTestAPI()
	api.service.err = &store.Error{Code: "ERR_IDENTITY_VERIFICATION_REQUIRED"}
	response := api.do("POST", "/api/v2/local/identity-verifications", ownerID, `{"result": "PASS"}`)
	assertError(t, response, http.StatusForbidden, "ERR_IDENTITY_VERIFICATION_REQUIRED")
	if !strings.Contains(response.Body.String(), "Las cuentas nuevas todavía no pueden verificar su identidad") {
		t.Errorf("it says %s", response.Body)
	}
}

func TestPeopleAreTheAccountsToSignInWith(t *testing.T) {
	assertJSON(t, newTestAPI().do("GET", "/api/v2/local/people", "", ""), http.StatusOK, `{"people": [
		{"name": "Rosa Quispe", "role": "Titular", "email": "rosa@libox.test", "staff": false},
		{"name": "Carmen Salas", "role": "Cumplimiento", "email": "carmen@libox.test", "staff": true}
	], "password": "test-password", "code": "123456"}`)
}

func TestInvalidBodiesAreRejectedBeforeTheService(t *testing.T) {
	const (
		create   = "/api/v2/clients"
		decide   = clientURL + "/kyb/decisions"
		activate = clientURL + "/activation"
		identity = "/api/v2/local/identity-verifications"
	)
	cases := map[string]struct{ path, body string }{
		"no body":                {create, ``},
		"not JSON":               {create, `kind=NATURAL`},
		"not an object":          {create, `[]`},
		"null":                   {create, `null`},
		"unknown field":          {create, `{"kind": "NATURAL", "display_name": "Sorteos Rosa", "market": "PE", "status": "ACTIVE"}`},
		"wrong type":             {create, `{"kind": "NATURAL", "display_name": 7, "market": "PE"}`},
		"something after":        {create, `{"kind": "NATURAL", "display_name": "Sorteos Rosa", "market": "PE"} {}`},
		"other kind":             {create, `{"kind": "JURIDICA", "display_name": "Sorteos Rosa", "market": "PE"}`},
		"other market":           {create, `{"kind": "NATURAL", "display_name": "Sorteos Rosa", "market": "CL"}`},
		"missing market":         {create, `{"kind": "NATURAL", "display_name": "Sorteos Rosa"}`},
		"empty name":             {create, `{"kind": "NATURAL", "display_name": "", "market": "PE"}`},
		"blank name":             {create, `{"kind": "NATURAL", "display_name": " \t ", "market": "PE"}`},
		"long name":              {create, `{"kind": "NATURAL", "display_name": "` + strings.Repeat("ñ", 121) + `", "market": "PE"}`},
		"NUL in the name":        {create, `{"kind": "NATURAL", "display_name": "Sorteos\u0000Rosa", "market": "PE"}`},
		"too large":              {create, `{"kind": "NATURAL", "display_name": "Sorteos Rosa", "market": "PE"` + strings.Repeat(" ", 64<<10) + `}`},
		"other outcome":          {decide, `{"outcome": "REJECTED", "reason": "Expediente completo", "expires_on": "2027-12-26"}`},
		"decision, blank reason": {decide, `{"outcome": "APPROVED", "reason": "  ", "expires_on": "2027-12-26"}`},
		"decision, long reason":  {decide, `{"outcome": "APPROVED", "reason": "` + strings.Repeat("a", 2001) + `", "expires_on": "2027-12-26"}`},
		"no expiry":              {decide, `{"outcome": "APPROVED", "reason": "Expediente completo"}`},
		"expiry with a time":     {decide, `{"outcome": "APPROVED", "reason": "Expediente completo", "expires_on": "2027-12-26T00:00:00Z"}`},
		"expiry not in calendar": {decide, `{"outcome": "APPROVED", "reason": "Expediente completo", "expires_on": "2027-02-30"}`},
		"expiry in year zero":    {decide, `{"outcome": "APPROVED", "reason": "Expediente completo", "expires_on": "0000-01-01"}`},
		"activation, no reason":  {activate, `{}`},
		"NUL in the reason":      {activate, `{"reason": "Organizador\u0000revisado"}`},
		"other identity result":  {identity, `{"result": "MAYBE"}`},
	}
	for name, test := range cases {
		t.Run(name, func(t *testing.T) {
			api := newTestAPI()
			assertError(t, api.do("POST", test.path, ownerID, test.body), http.StatusBadRequest, "ERR_REQUEST_INVALID")
			assertCalls(t, api.service)
		})
	}
}

func TestIdentifierThatIsNotAUUIDIsNotFound(t *testing.T) {
	for _, route := range []struct{ method, suffix string }{
		{"GET", ""}, {"POST", "/kyb"}, {"POST", "/kyb/decisions"}, {"POST", "/activation"},
	} {
		for _, id := range []string{"7", "c1000000-0000-4000-8000-00000000000g", clientID + "0", "%27%20or%201=1"} {
			api := newTestAPI()
			assertError(t, api.do(route.method, "/api/v2/clients/"+id+route.suffix, ownerID, ""), http.StatusNotFound, "ERR_RESOURCE_NOT_FOUND")
			assertCalls(t, api.service)
		}
	}
}

func TestUnknownRouteIsNotFoundWithTheSameShape(t *testing.T) {
	for _, route := range []struct{ method, path string }{{"GET", "/"}, {"GET", "/api/v2/draws"}, {"DELETE", clientURL}} {
		assertError(t, newTestAPI().do(route.method, route.path, ownerID, ""), http.StatusNotFound, "ERR_RESOURCE_NOT_FOUND")
	}
}

func TestTraceIDIsKeptWhenItIsAUUIDAndMadeOtherwise(t *testing.T) {
	send := func(trace string) string {
		request := httptest.NewRequest("GET", "http://localhost/healthz", nil)
		request.Header.Set("X-Trace-Id", trace)
		response := httptest.NewRecorder()
		newTestAPI().handler.ServeHTTP(response, request)
		return response.Header().Get("X-Trace-Id")
	}
	if got := send(traceID); got != traceID {
		t.Errorf("the trace id became %q", got)
	}
	first, second := send(""), send("not a uuid")
	if !uuidV4.MatchString(first) || !uuidV4.MatchString(second) || first == second {
		t.Errorf("made %q and %q", first, second)
	}
}

func TestResponsesAreNotCached(t *testing.T) {
	api := newTestAPI()
	for _, response := range []*httptest.ResponseRecorder{
		api.do("GET", "/api/v2/clients", ownerID, ""),
		api.do("GET", "/api/v2/clients", "", ""),
	} {
		if got := response.Header().Get("Cache-Control"); got != "no-store" {
			t.Errorf("Cache-Control %q", got)
		}
		if got := response.Header().Get("Content-Type"); got != "application/json; charset=utf-8" {
			t.Errorf("Content-Type %q", got)
		}
	}
}

func TestPanicBecomesAnInternalError(t *testing.T) {
	api := newTestAPI()
	api.service.panics = errors.New("secret detail")
	response := api.do("GET", "/api/v2/clients", ownerID, "")
	assertError(t, response, http.StatusInternalServerError, "ERR_INTERNAL")
	if strings.Contains(response.Body.String(), "secret detail") {
		t.Error("the panic reached the response")
	}
	if log := api.log.String(); !strings.Contains(log, "secret detail") || !strings.Contains(log, traceID) {
		t.Errorf("the panic is not in the log with its trace id: %s", log)
	}
}
