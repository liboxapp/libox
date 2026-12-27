package httpapi

import (
	"errors"
	"net/http"
	"strings"

	"github.com/liboxapp/libox/backend/internal/clients"
)

// Codes this service makes itself; the rest come from the database.
const (
	codeInvalidRequest     = "ERR_REQUEST_INVALID"
	codeNotFound           = "ERR_RESOURCE_NOT_FOUND"
	codeInvalidCredentials = "ERR_AUTH_INVALID_CREDENTIALS"
	codeInternal           = "ERR_INTERNAL"
)

const (
	forbiddenMessage  = "Quien actúa no tiene permiso para esta acción."
	notFoundMessage   = "No encontramos lo que buscas."
	internalMessage   = "Algo falló de nuestro lado. Inténtalo otra vez en unos minutos."
	unreadableMessage = "No pudimos leer los datos enviados. Revísalos e inténtalo otra vez."
)

// invalidRequest is a request rejected before the service. Its message is for the user.
type invalidRequest struct {
	message string
	cause   error
}

func (e *invalidRequest) Error() string {
	if e.cause == nil {
		return e.message
	}
	return e.message + ": " + e.cause.Error()
}

// failure is what the user gets to know about an error.
type failure struct {
	status  int
	code    string
	message string
}

type rule struct {
	status  int
	message string
}

var rules = map[string]rule{
	codeInvalidCredentials: {http.StatusUnauthorized, "Elige quién actúa para continuar."},
	codeNotFound:           {http.StatusNotFound, notFoundMessage},

	"ERR_OPER_NOT_FOUND":       {http.StatusNotFound, notFoundMessage},
	"ERR_KYB_APPROVER_SUBROLE": {http.StatusForbidden, forbiddenMessage},

	"ERR_CLIENT_INVALID_TRANSITION":     {http.StatusConflict, "El organizador cambió de estado y ya no admite esta acción."},
	"ERR_CLIENT_KYB_INVALID_TRANSITION": {http.StatusConflict, "El expediente cambió de estado y ya no admite esta acción."},
	"ERR_CLIENT_NOT_PENDING_KYB":        {http.StatusConflict, "El organizador ya no está pendiente."},
	"ERR_CLIENT_KYB_REQUIRED":           {http.StatusConflict, "Falta un expediente aprobado y vigente para activar al organizador."},
	"ERR_CLIENT_KYB_COVERAGE":           {http.StatusConflict, "Un organizador activo no puede quedarse sin expediente aprobado."},
	"ERR_CLIENT_KYB_ALREADY_SUBMITTED":  {http.StatusConflict, "Ya presentaste el expediente de este organizador."},
	"ERR_CLIENT_HOLDER_MISSING":         {http.StatusConflict, "El organizador no tiene un titular registrado."},
	"ERR_CLIENT_HOLDER_UNVERIFIED":      {http.StatusConflict, "Falta verificar la identidad del titular."},
	"ERR_CLIENT_LEGAL_REQUIREMENT":      {http.StatusConflict, "Al organizador le falta cumplir un requisito legal."},
	"ERR_CLIENT_ALREADY_EXISTS":         {http.StatusConflict, "Ya tienes un organizador. Ábrelo desde la lista."},
	"ERR_CLIENT_OWNER_EXISTS":           {http.StatusConflict, "El organizador ya tiene un titular."},
	"ERR_CLIENT_MEMBER_EXISTS":          {http.StatusConflict, "Esa persona ya forma parte del organizador."},
	"ERR_GUARD_NOT_SATISFIED":           {http.StatusConflict, "Falta cumplir un requisito para esta acción."},

	"ERR_CLIENT_REASON_REQUIRED": {http.StatusBadRequest, "Explica el motivo con más detalle."},
	"ERR_KYB_EXPIRY_NOT_FUTURE":  {http.StatusBadRequest, "Elige una fecha de vencimiento posterior a hoy. Desde las 19:00 de Lima ya cuenta el día siguiente."},
	"ERR_FSM_DATA_INVALID":       {http.StatusBadRequest, unreadableMessage},
	"ERR_OPER_ARGUMENT":          {http.StatusBadRequest, unreadableMessage},

	// Defects of the system: the code helps whoever reads the report, the message stays generic.
	"ERR_GUARD_EDGE_DISABLED":     {http.StatusInternalServerError, internalMessage},
	"ERR_GUARD_UNKNOWN_PREDICATE": {http.StatusInternalServerError, internalMessage},
	"ERR_GUARD_INVALID_INPUT":     {http.StatusInternalServerError, internalMessage},
	"ERR_GUARD_EVALUATION_FAILED": {http.StatusInternalServerError, internalMessage},
}

// failureOf translates an error. Whatever it does not know is an internal error.
func failureOf(err error) failure {
	var invalid *invalidRequest
	if errors.As(err, &invalid) {
		return failure{http.StatusBadRequest, codeInvalidRequest, invalid.message}
	}
	var coded *clients.Error
	if errors.As(err, &coded) {
		if found, ok := rules[coded.Code]; ok {
			return failure{found.status, coded.Code, found.message}
		}
		if strings.HasPrefix(coded.Code, "ERR_RBAC_") {
			return failure{http.StatusForbidden, coded.Code, forbiddenMessage}
		}
	}
	return failure{http.StatusInternalServerError, codeInternal, internalMessage}
}
