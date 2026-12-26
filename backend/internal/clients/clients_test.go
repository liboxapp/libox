package clients

import (
	"errors"
	"fmt"
	"testing"
)

func TestActorIsStaffOnlyWithASubrole(t *testing.T) {
	if (Actor{ID: "a"}).IsStaff() {
		t.Error("an owner counts as staff")
	}
	if !(Actor{ID: "a", Subrole: "ADMIN_RISK"}).IsStaff() {
		t.Error("a person with a subrole does not count as staff")
	}
}

func TestErrorKeepsItsCodeAndItsCauseWhenWrapped(t *testing.T) {
	cause := errors.New("raised by the database")
	err := fmt.Errorf("activate: %w", &Error{Code: "ERR_CLIENT_KYB_REQUIRED", Cause: cause})

	var coded *Error
	if !errors.As(err, &coded) || coded.Code != "ERR_CLIENT_KYB_REQUIRED" {
		t.Fatalf("the code is lost: %v", err)
	}
	if !errors.Is(err, cause) {
		t.Error("the cause is lost")
	}
	if got := coded.Error(); got != "ERR_CLIENT_KYB_REQUIRED: raised by the database" {
		t.Errorf("Error() = %q", got)
	}
	if got := (&Error{Code: "ERR_RESOURCE_NOT_FOUND"}).Error(); got != "ERR_RESOURCE_NOT_FOUND" {
		t.Errorf("Error() without a cause = %q", got)
	}
}
