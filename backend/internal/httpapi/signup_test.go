package httpapi

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"reflect"
	"strings"
	"testing"
	"testing/synctest"
	"time"

	"github.com/liboxapp/libox/backend/internal/auth"
	"github.com/liboxapp/libox/backend/internal/pii"
	"github.com/liboxapp/libox/backend/internal/signup"
	"github.com/liboxapp/libox/backend/internal/store"
)

const (
	challengeID = "c1000000-0000-4000-8000-000000000001"
	versionID   = "b1000000-0000-4000-8000-000000000009"
)

var evidenceHash = strings.Repeat("0123456789abcdef", 4)

// fakeSignUp records what it is asked, and takes its time to answer.
type fakeSignUp struct {
	calls [][]string
	input signup.Input
	takes time.Duration
	err   error
}

func (f *fakeSignUp) record(call ...string) error {
	f.calls = append(f.calls, call)
	time.Sleep(f.takes)
	return f.err
}

func (f *fakeSignUp) Requirements(context.Context) (signup.Requirements, error) {
	return signup.Requirements{MinAge: 18, TimeZone: "America/Lima", Documents: []signup.Document{
		{Code: "TERMS_OF_USE", Title: "Términos de uso", Version: 2, VersionID: versionID, BodyHash: evidenceHash},
	}}, f.record("Requirements")
}

func (f *fakeSignUp) Register(_ context.Context, trace string, in signup.Input) (string, error) {
	f.input = in
	return challengeID, f.record("Register", trace)
}

func (f *fakeSignUp) Confirm(_ context.Context, trace, challenge, code string) error {
	return f.record("Confirm", trace, challenge, code)
}

func (f *fakeSignUp) Resend(_ context.Context, trace, challenge string) error {
	return f.record("Resend", trace, challenge)
}

var registerJSON = `{"email": "ana@libox.test", "password": "a good password", "phone": "+51987654321", "birth_date": "1990-02-28",
	"accepted_documents": [{"document_version_id": "` + versionID + `", "evidence_hash": "` + evidenceHash + `"}]}`

const (
	registerPath = "/api/v2/auth/register"
	verifyPath   = "/api/v2/auth/verify-contact"
	resendPath   = "/api/v2/auth/resend-contact"
	verifyJSON   = `{"challenge_id": "` + challengeID + `", "token": "123456"}`
	resendJSON   = `{"challenge_id": "` + challengeID + `"}`
)

// signUpAnswer asks inside a bubble, where time only passes when everybody waits.
func signUpAnswer(t *testing.T, prepare func(*fakeSignUp), method, path, body string) (response *httptest.ResponseRecorder, api *testAPI, took time.Duration) {
	t.Helper()
	synctest.Test(t, func(t *testing.T) {
		api = newTestAPI()
		if prepare != nil {
			prepare(api.signUp)
		}
		start := time.Now()
		response = api.do(method, path, "", body)
		took = time.Since(start)
	})
	for _, personal := range []string{"ana@", "987654321", "1990-02-28", "a good password", `123456"`} {
		if strings.Contains(api.log.String(), personal) {
			t.Errorf("the log says %q: %s", personal, api.log)
		}
	}
	return response, api, took
}

func TestRegister(t *testing.T) {
	response, api, _ := signUpAnswer(t, nil, "POST", registerPath, registerJSON)
	assertJSON(t, response, http.StatusAccepted, `{"challenge_id": "`+challengeID+`",
		"message": "Si corresponde, recibirás instrucciones para continuar.", "trace_id": "`+traceID+`"}`)
	want := signup.Input{Email: "ana@libox.test", Password: "a good password", Phone: "+51987654321", BirthDate: "1990-02-28",
		Accepted: []signup.Acceptance{{VersionID: versionID, EvidenceHash: evidenceHash}}, Address: netip.MustParseAddr("192.0.2.1")}
	if !reflect.DeepEqual(api.signUp.input, want) {
		t.Errorf("input = %+v, want %+v", api.signUp.input, want)
	}
	if want := [][]string{{"Register", traceID}}; !reflect.DeepEqual(api.signUp.calls, want) {
		t.Errorf("calls = %v", api.signUp.calls)
	}
}

func TestTheVisitorIsWhoTheWebSays(t *testing.T) {
	for forwarded, want := range map[string]string{
		"203.0.113.9": "203.0.113.9", "2001:db8::1": "2001:db8::1",
		"": "192.0.2.1", "somebody": "192.0.2.1", "203.0.113.9, 198.51.100.1": "192.0.2.1",
	} {
		synctest.Test(t, func(t *testing.T) {
			api := newTestAPI()
			request := httptest.NewRequest("POST", registerPath, strings.NewReader(registerJSON))
			request.Host = "127.0.0.1:8080"
			request.Header.Set("X-Forwarded-For", forwarded)
			request.Header.Set("User-Agent", "a browser")
			api.handler.ServeHTTP(httptest.NewRecorder(), request)
			if got := api.signUp.input; got.Address.String() != want || got.UserAgent != "a browser" {
				t.Errorf("with %q the visitor is %s, %q", forwarded, got.Address, got.UserAgent)
			}
		})
	}
}

// Whoever asks must not learn from the clock whether an email has an account.
func TestTheAnswersOfASignUpTakeTheSame(t *testing.T) {
	refused := &store.Error{Code: auth.CodeInvalidCredentials}
	for _, route := range []struct{ path, body string }{{registerPath, registerJSON}, {verifyPath, verifyJSON}, {resendPath, resendJSON}} {
		for name, prepare := range map[string]func(*fakeSignUp){
			"at once":         func(*fakeSignUp) {},
			"in a while":      func(f *fakeSignUp) { f.takes = 700 * time.Millisecond },
			"refused at once": func(f *fakeSignUp) { f.err = refused },
		} {
			if _, _, took := signUpAnswer(t, prepare, "POST", route.path, route.body); took != time.Second {
				t.Errorf("%s %s: it took %s", route.path, name, took)
			}
		}
		if _, _, took := signUpAnswer(t, func(f *fakeSignUp) { f.takes = 1500 * time.Millisecond }, "POST", route.path, route.body); took != 1500*time.Millisecond {
			t.Errorf("%s: a slow answer took %s", route.path, took)
		}
	}
}

func TestNobodyWaitsForAnAnswerThatNobodyReads(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		ctx, cancel := context.WithTimeout(t.Context(), 100*time.Millisecond)
		defer cancel()
		request := httptest.NewRequestWithContext(ctx, "POST", resendPath, strings.NewReader(resendJSON))
		request.Host = "127.0.0.1:8080"
		start := time.Now()
		newTestAPI().handler.ServeHTTP(httptest.NewRecorder(), request)
		if took := time.Since(start); took != 100*time.Millisecond {
			t.Errorf("it waited %s", took)
		}
	})
}

func TestVerifyContact(t *testing.T) {
	response, api, _ := signUpAnswer(t, nil, "POST", verifyPath, verifyJSON)
	assertJSON(t, response, http.StatusOK, `{"status": "VERIFIED", "trace_id": "`+traceID+`"}`)
	if want := [][]string{{"Confirm", traceID, challengeID, "123456"}}; !reflect.DeepEqual(api.signUp.calls, want) {
		t.Errorf("calls = %v", api.signUp.calls)
	}
}

func TestEveryCodeThatDoesNotWorkGetsTheSameAnswer(t *testing.T) {
	prepare := func(f *fakeSignUp) {
		f.err = &store.Error{Code: auth.CodeInvalidCredentials, Cause: errors.New("EXPIRED")}
	}
	response, _, _ := signUpAnswer(t, prepare, "POST", verifyPath, verifyJSON)
	message := assertError(t, response, http.StatusUnauthorized, auth.CodeInvalidCredentials)
	// It is also the answer when the provider fails, so it does not say that the code is wrong.
	if want := "No pudimos confirmar tu correo con ese código. Inténtalo otra vez o pide otro."; message != want {
		t.Errorf("message = %q", message)
	}
}

func TestResendContact(t *testing.T) {
	response, api, _ := signUpAnswer(t, nil, "POST", resendPath, resendJSON)
	assertJSON(t, response, http.StatusAccepted, `{"message": "Si corresponde, recibirás otro código.", "trace_id": "`+traceID+`"}`)
	if want := [][]string{{"Resend", traceID, challengeID}}; !reflect.DeepEqual(api.signUp.calls, want) {
		t.Errorf("calls = %v", api.signUp.calls)
	}
}

func TestRegisterRequirements(t *testing.T) {
	response, _, took := signUpAnswer(t, nil, "GET", registerPath+"/requirements", "")
	assertJSON(t, response, http.StatusOK, `{"min_age_years": 18, "market_timezone": "America/Lima", "documents": [
		{"code": "TERMS_OF_USE", "title": "Términos de uso", "version": 2, "document_version_id": "`+versionID+`", "evidence_hash": "`+evidenceHash+`"}]}`)
	if took != 0 {
		t.Errorf("it waited %s, and it tells nothing of anybody", took)
	}
}

func TestWhatIsWrittenWrongInASignUpIsSaid(t *testing.T) {
	for failure, want := range map[error]string{
		pii.ErrBadEmail:          "Escribe un correo válido, como nombre@correo.com.",
		signup.ErrTestEmailsOnly: "Este es un entorno de pruebas. Usa un correo inventado que termine en @libox.test.",
		pii.ErrBadPhone:          "Escribe un celular válido, con el código del país.",
		signup.ErrBadPassword:    "Usa una contraseña de 12 a 72 caracteres. Las tildes y los emojis cuentan por más de uno.",
		signup.ErrBadBirthDate:   "Escribe una fecha de nacimiento válida.",
	} {
		response, _, _ := signUpAnswer(t, func(f *fakeSignUp) { f.err = failure }, "POST", registerPath, registerJSON)
		if message := assertError(t, response, http.StatusBadRequest, "ERR_REQUEST_INVALID"); message != want {
			t.Errorf("%v: %q", failure, message)
		}
	}
}

func TestTheRefusalsOfASignUp(t *testing.T) {
	for _, test := range []struct {
		code    string
		status  int
		message string
		alarm   bool
	}{
		{"ERR_IDENTITY_UNDERAGE", http.StatusForbidden, "Debes ser mayor de edad para usar Libox.", false},
		{"ERR_AUTH_RATE_LIMITED", http.StatusTooManyRequests, "Demasiados intentos. Espera unos minutos.", false},
		{"ERR_LEGAL_ACCEPTANCE_REQUIRED", http.StatusUnprocessableEntity, "Para crear tu cuenta tienes que aceptar los documentos.", false},
		{"ERR_LEGAL_EVIDENCE_MISMATCH", http.StatusUnprocessableEntity, "Los documentos cambiaron mientras rellenabas el formulario. Acéptalos otra vez.", false},
		{"ERR_LEGAL_NOT_EFFECTIVE", http.StatusUnprocessableEntity, "Los documentos cambiaron mientras rellenabas el formulario. Acéptalos otra vez.", false},
		{"ERR_LEGAL_NO_EFFECTIVE_VERSION", http.StatusServiceUnavailable, "Ahora mismo no se pueden crear cuentas. Inténtalo más tarde.", true},
		{"ERR_AUTH_UNAVAILABLE", http.StatusServiceUnavailable, "Ahora mismo no podemos comprobar tu acceso. Inténtalo en unos minutos.", true},
	} {
		response, api, _ := signUpAnswer(t, func(f *fakeSignUp) { f.err = &store.Error{Code: test.code} }, "POST", registerPath, registerJSON)
		if message := assertError(t, response, test.status, test.code); message != test.message {
			t.Errorf("%s: %q", test.code, message)
		}
		if alarm := strings.Contains(api.log.String(), `"level":"ERROR"`); alarm != test.alarm {
			t.Errorf("%s: alarm = %t: %s", test.code, alarm, api.log)
		}
	}
	response, _, _ := signUpAnswer(t, func(f *fakeSignUp) { f.err = &store.Error{Code: "ERR_LEGAL_NO_EFFECTIVE_VERSION"} }, "GET", registerPath+"/requirements", "")
	assertError(t, response, http.StatusServiceUnavailable, "ERR_LEGAL_NO_EFFECTIVE_VERSION")
}

func TestWhoAsksTooSoonIsToldHowLongToWait(t *testing.T) {
	for _, test := range []struct {
		after           time.Duration
		header, message string
	}{
		{time.Second, "1", "Espera un minuto e inténtalo otra vez."},
		{60 * time.Second, "60", "Espera un minuto e inténtalo otra vez."},
		{61 * time.Second, "61", "Espera 2 minutos e inténtalo otra vez."},
		{time.Hour, "3600", "Espera 60 minutos e inténtalo otra vez."},
	} {
		for path, body := range map[string]string{registerPath: registerJSON, resendPath: resendJSON} {
			response, _, _ := signUpAnswer(t, func(f *fakeSignUp) { f.err = &signup.TooSoon{After: test.after} }, "POST", path, body)
			message := assertError(t, response, http.StatusTooManyRequests, "ERR_AUTH_RATE_LIMITED")
			if header := response.Header().Get("Retry-After"); header != test.header || message != test.message {
				t.Errorf("%s after %s: Retry-After %q, %q", path, test.after, header, message)
			}
		}
	}
}

// Of any other failure the visitor learns nothing.
func TestADefectOfASignUpIsNotExplained(t *testing.T) {
	for _, failure := range []error{errors.New("the connection was lost"), pii.ErrUnreadable} {
		response, _, _ := signUpAnswer(t, func(f *fakeSignUp) { f.err = failure }, "POST", registerPath, registerJSON)
		assertError(t, response, http.StatusInternalServerError, "ERR_INTERNAL")
	}
}

func TestASignUpWithoutItsShapeDoesNotReachTheService(t *testing.T) {
	document := `{"document_version_id": "` + versionID + `", "evidence_hash": "` + evidenceHash + `"}`
	documents := func(list string) string {
		return `{"email": "a", "password": "b", "phone": "c", "birth_date": "d", "accepted_documents": [` + list + `]}`
	}
	for name, request := range map[string]struct{ path, body string }{
		"not JSON":                   {registerPath, "hello"},
		"no JSON for a code":         {verifyPath, "hello"},
		"no JSON for another code":   {resendPath, "hello"},
		"something else":             {registerPath, `{"email": "a", "role": "ADMIN_SUPER"}`},
		"no documents":               {registerPath, documents("")},
		"too many documents":         {registerPath, documents(strings.Repeat(document+",", 20) + document)},
		"a version without its id":   {registerPath, documents(`{"document_version_id": "1", "evidence_hash": "` + evidenceHash + `"}`)},
		"a short hash":               {registerPath, documents(`{"document_version_id": "` + versionID + `", "evidence_hash": "abc"}`)},
		"a hash in capitals":         {registerPath, documents(`{"document_version_id": "` + versionID + `", "evidence_hash": "` + strings.ToUpper(evidenceHash) + `"}`)},
		"a code without its form":    {verifyPath, `{"challenge_id": "` + challengeID + `", "token": "12345"}`},
		"a code of letters":          {verifyPath, `{"challenge_id": "` + challengeID + `", "token": "abcdef"}`},
		"a code of no sign-up":       {verifyPath, `{"challenge_id": "1", "token": "123456"}`},
		"another code of no sign-up": {resendPath, `{"challenge_id": "1"}`},
	} {
		response, api, _ := signUpAnswer(t, nil, "POST", request.path, request.body)
		if response.Code != http.StatusBadRequest || api.signUp.calls != nil {
			t.Errorf("%s: status %d, calls %v", name, response.Code, api.signUp.calls)
		}
	}
	response, _, _ := signUpAnswer(t, nil, "POST", registerPath, documents(strings.TrimSuffix(strings.Repeat(document+",", 20), ",")))
	if response.Code != http.StatusAccepted {
		t.Errorf("20 documents: status %d", response.Code)
	}
}

func TestWithoutASignUpItsRoutesDoNotExist(t *testing.T) {
	api := newTestAPI()
	handler := New(api.auth, nil, api.service, api.raffles, testFixtures, testLogger(api))
	request := httptest.NewRequest("POST", registerPath, strings.NewReader(registerJSON))
	request.Host = "127.0.0.1:8080"
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request)
	assertError(t, response, http.StatusNotFound, "ERR_RESOURCE_NOT_FOUND")
}
