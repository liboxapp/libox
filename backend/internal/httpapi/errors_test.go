package httpapi

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/liboxapp/libox/backend/internal/clients"
)

const causeText = "SQLSTATE P0001 on table clients"

// reject sends an activation that the service rejects with err.
func reject(t *testing.T, err error) (api *testAPI, status int, message, code string) {
	t.Helper()
	api = newTestAPI()
	api.service.err = err
	response := api.do("POST", clientURL+"/activation", staffID, `{"reason": "Organizador revisado"}`)
	var body struct{ Error struct{ Code string } }
	if err := json.Unmarshal(response.Body.Bytes(), &body); err != nil {
		t.Fatalf("the body is not JSON: %q", response.Body)
	}
	code = body.Error.Code
	message = assertError(t, response, response.Code, code)
	if strings.Contains(response.Body.String(), causeText) {
		t.Errorf("the cause reached the response: %s", response.Body)
	}
	return api, response.Code, message, code
}

func TestServiceErrorsBecomeHTTP(t *testing.T) {
	statuses := map[int][]string{
		http.StatusForbidden: {
			"ERR_RBAC_FORBIDDEN", "ERR_RBAC_INCOMPATIBLE", "ERR_RBAC_NOT_LISTED_ANYWHERE", "ERR_KYB_APPROVER_SUBROLE",
		},
		http.StatusNotFound: {"ERR_RESOURCE_NOT_FOUND", "ERR_OPER_NOT_FOUND"},
		http.StatusConflict: {
			"ERR_CLIENT_INVALID_TRANSITION", "ERR_CLIENT_KYB_INVALID_TRANSITION", "ERR_CLIENT_KYB_REQUIRED",
			"ERR_CLIENT_KYB_COVERAGE", "ERR_CLIENT_HOLDER_MISSING", "ERR_CLIENT_HOLDER_UNVERIFIED",
			"ERR_CLIENT_ALREADY_EXISTS", "ERR_CLIENT_OWNER_EXISTS", "ERR_CLIENT_MEMBER_EXISTS",
			"ERR_CLIENT_NOT_PENDING_KYB", "ERR_CLIENT_LEGAL_REQUIREMENT", "ERR_CLIENT_KYB_ALREADY_SUBMITTED",
			"ERR_GUARD_NOT_SATISFIED",
		},
		http.StatusBadRequest: {
			"ERR_CLIENT_REASON_REQUIRED", "ERR_KYB_EXPIRY_NOT_FUTURE", "ERR_FSM_DATA_INVALID", "ERR_OPER_ARGUMENT",
		},
		http.StatusInternalServerError: {
			"ERR_GUARD_EDGE_DISABLED", "ERR_GUARD_UNKNOWN_PREDICATE", "ERR_GUARD_INVALID_INPUT", "ERR_GUARD_EVALUATION_FAILED",
		},
	}
	for status, codes := range statuses {
		for _, code := range codes {
			t.Run(code, func(t *testing.T) {
				err := fmt.Errorf("activate: %w", &clients.Error{Code: code, Cause: errors.New(causeText)})
				_, gotStatus, _, gotCode := reject(t, err)
				if gotStatus != status || gotCode != code {
					t.Errorf("got %d %s, want %d %s", gotStatus, gotCode, status, code)
				}
			})
		}
	}
}

// The code of the database is for this service. A person gets the one of the contract, and what is still
// open to them.
func TestASelfExclusionTellsWhatIsStillPossible(t *testing.T) {
	api, status, message, code := reject(t, &clients.Error{Code: "ERR_ORDER_SELF_EXCLUDED", Cause: errors.New(causeText)})
	if status != http.StatusForbidden || code != "ERR_LIMIT_SELF_EXCLUDED" {
		t.Errorf("got %d %s, want 403 ERR_LIMIT_SELF_EXCLUDED", status, code)
	}
	for _, open := range []string{"historial", "premios", "saldo"} {
		if !strings.Contains(message, open) {
			t.Errorf("the message does not speak of %q: %s", open, message)
		}
	}
	if !strings.Contains(api.log.String(), "ERR_ORDER_SELF_EXCLUDED") {
		t.Errorf("the log does not keep the code of the database: %s", api.log)
	}
}

func TestUnforeseenErrorsAreInternal(t *testing.T) {
	_, _, internal, _ := reject(t, errors.New(causeText))
	for name, err := range map[string]error{
		"without a code": errors.New(causeText),
		"unknown code":   &clients.Error{Code: "ERR_SOMETHING_NEW", Cause: errors.New(causeText)},
		"empty code":     &clients.Error{Cause: errors.New(causeText)},
	} {
		_, status, message, code := reject(t, err)
		if status != http.StatusInternalServerError || code != "ERR_INTERNAL" || message != internal {
			t.Errorf("%s: got %d %s %q", name, status, code, message)
		}
	}

	_, _, message, _ := reject(t, &clients.Error{Code: "ERR_GUARD_EDGE_DISABLED"})
	if message != internal {
		t.Errorf("a system defect explains itself to the user: %q", message)
	}
}

func TestMessagesTheBrowserScenarioReads(t *testing.T) {
	for code, want := range map[string]string{
		"ERR_RBAC_FORBIDDEN":         "no tiene permiso",
		"ERR_CLIENT_KYB_REQUIRED":    "expediente aprobado",
		"ERR_CLIENT_REASON_REQUIRED": "Explica el motivo con más detalle",
	} {
		if _, _, message, _ := reject(t, &clients.Error{Code: code}); !strings.Contains(message, want) {
			t.Errorf("%s says %q, without %q", code, message, want)
		}
	}
}

func TestTheCauseGoesToTheLogWithItsCodeAndTraceID(t *testing.T) {
	for _, code := range []string{"ERR_CLIENT_KYB_REQUIRED", "ERR_SOMETHING_NEW"} {
		api, _, _, _ := reject(t, &clients.Error{Code: code, Cause: errors.New(causeText)})
		for _, want := range []string{causeText, code, traceID} {
			if log := api.log.String(); !strings.Contains(log, want) {
				t.Errorf("%q is not in the log: %s", want, log)
			}
		}
	}
}
