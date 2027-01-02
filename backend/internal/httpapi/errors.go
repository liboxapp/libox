package httpapi

import (
	"errors"
	"net/http"
	"strings"

	"github.com/liboxapp/libox/backend/internal/auth"
	"github.com/liboxapp/libox/backend/internal/clients"
)

// Codes this service makes itself; the rest come from the database.
const (
	codeInvalidRequest = "ERR_REQUEST_INVALID"
	codeNotFound       = "ERR_RESOURCE_NOT_FOUND"
	codeInternal       = "ERR_INTERNAL"

	// From the database.
	codeArgument          = "ERR_OPER_ARGUMENT"
	codeCatalogIncomplete = "ERR_LEGAL_GATE_CATALOG_INCOMPLETE"
	codeIdentityRequired  = "ERR_IDENTITY_VERIFICATION_REQUIRED"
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
	codeNotFound: {http.StatusNotFound, notFoundMessage},

	// Access. The messages are the ones of L3 V27, but for the last.
	auth.CodeInvalidCredentials: {http.StatusUnauthorized, "Los datos de acceso no son correctos."},
	auth.CodeCodeRequired:       {http.StatusUnauthorized, "Se requiere verificación adicional."},
	auth.CodeExpired:            {http.StatusUnauthorized, "La sesión expiró. Ingresa nuevamente."},
	auth.CodeReuse:              {http.StatusUnauthorized, "Se detectó un problema de seguridad. Ingresa nuevamente."},
	auth.CodeRateLimited:        {http.StatusTooManyRequests, "Demasiados intentos. Espera unos minutos."},
	auth.CodeUnavailable:        {http.StatusServiceUnavailable, "Ahora mismo no podemos comprobar tu acceso. Inténtalo en unos minutos."},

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
	"ERR_RAFFLE_REASON_REQUIRED": {http.StatusBadRequest, "Explica el motivo con más detalle."},
	"ERR_KYB_EXPIRY_NOT_FUTURE":  {http.StatusBadRequest, "Elige una fecha de vencimiento posterior a hoy. Desde las 19:00 de Lima ya cuenta el día siguiente."},
	"ERR_FSM_DATA_INVALID":       {http.StatusBadRequest, unreadableMessage},
	codeArgument:                 {http.StatusBadRequest, unreadableMessage},

	// Raffles. The status of each one is the one of L3 V27, §8.2, when it has one.
	"ERR_MARKET_SUSPENDED": {http.StatusServiceUnavailable, "Esto no está disponible ahora mismo. Inténtalo más tarde."},

	// An action without documents in the catalog. It lets nobody go on, and somebody at Libox has to fix it.
	codeCatalogIncomplete: {http.StatusServiceUnavailable, "Esto no está disponible ahora mismo. Inténtalo más tarde."},

	"ERR_RAFFLE_INVALID_TRANSITION":     {http.StatusConflict, "El sorteo cambió de estado y ya no admite esta acción."},
	"ERR_OPER_STATE":                    {http.StatusConflict, "El sorteo cambió de estado y ya no admite esta acción."},
	"ERR_RAFFLE_ORGANIZER_NOT_ACTIVE":   {http.StatusConflict, "El organizador de este sorteo no está activo."},
	"ERR_RAFFLE_SLUG_TAKEN":             {http.StatusConflict, "Esa dirección ya la usa otro sorteo. Elige otra."},
	"ERR_RAFFLE_TERMS_FROZEN":           {http.StatusConflict, "Las bases de este sorteo ya no se pueden cambiar."},
	"ERR_RAFFLE_TERMS_TEMPLATE_INVALID": {http.StatusConflict, "La plantilla de las bases ya no está en vigor. Hay que crear otro sorteo."},
	"ERR_RAFFLE_FEE_OFF_SCHEDULE":       {http.StatusConflict, "La comisión cambió desde que se envió el sorteo. Hay que crear otro."},
	"ERR_PRIZE_VALUATION_FROZEN":        {http.StatusConflict, "La valoración de este premio ya está cerrada."},
	"ERR_ORDER_INSUFFICIENT_INVENTORY":  {http.StatusConflict, "No quedan tantos boletos."},
	"ERR_ORDER_RAFFLE_NOT_SELLING":      {http.StatusConflict, "Este sorteo no está vendiendo boletos."},
	"ERR_ORDER_IDEMPOTENCY_CONFLICT":    {http.StatusConflict, "Esa clave ya se usó en otra compra. Vuelve a empezar."},
	"ERR_ORDER_RESERVATION_EXPIRED":     {http.StatusConflict, "Esta compra ya no admite un pago: ya está pagada, o se acabó su tiempo."},
	"ERR_ORDER_PAYMENT_PENDING":         {http.StatusConflict, "Esta compra ya tiene un cobro en marcha."},
	"ERR_PAYMENT_STATE_TERMINAL":        {http.StatusConflict, "Ese cobro ya está cerrado."},
	"ERR_PAYMENT_STATE_REGRESSION":      {http.StatusConflict, "Ese cobro ya está cerrado."},
	"ERR_LEGAL_ALREADY_ACCEPTED":        {http.StatusConflict, "Ese documento ya consta como aceptado."},
	"ERR_LEGAL_EVIDENCE_MISMATCH":       {http.StatusConflict, "El documento cambió. Léelo otra vez y acéptalo."},
	"ERR_LEGAL_NOT_EFFECTIVE":           {http.StatusConflict, "Esa versión del documento no está en vigor."},
	"ERR_LEGAL_NO_EFFECTIVE_VERSION":    {http.StatusConflict, "Un documento legal no tiene versión en vigor. Aceptarlo otra vez no lo arregla: tiene que publicarla Libox."},

	"ERR_OPER_BAND_UNSUPPORTED":             {http.StatusUnprocessableEntity, "Hoy solo se aprueban premios de hasta S/ 1,000."},
	"ERR_PRIZE_DEVIATION_REJECTED":          {http.StatusUnprocessableEntity, "El valor del premio se aleja demasiado de los precios del mercado."},
	"ERR_PRIZE_VALUATION_INVALID":           {http.StatusUnprocessableEntity, "El valor aprobado no puede pasar del que declaró el organizador."},
	"ERR_VALUATION_INSUFFICIENT_REFERENCES": {http.StatusUnprocessableEntity, "Faltan precios: hacen falta los de dos comercios distintos, recientes."},
	"ERR_RAFFLE_BELOW_FLOOR":                {http.StatusUnprocessableEntity, "Lo que recauda el sorteo no cubre el premio y la comisión."},
	"ERR_RAFFLE_ABOVE_CEILING":              {http.StatusUnprocessableEntity, "El sorteo recauda demasiado para lo que vale el premio."},
	"ERR_RAFFLE_DURATION_OUT_OF_RANGE":      {http.StatusUnprocessableEntity, "La venta de este sorteo dura más o menos de lo permitido."},
	"ERR_RAFFLE_LEGAL_REQUIREMENT":          {http.StatusUnprocessableEntity, "Falta acreditar un requisito legal de este sorteo."},
	"ERR_REGISTRABLE_ROUTE_CANCEL":          {http.StatusUnprocessableEntity, "Con este tipo de premio, si nadie lo reclama el sorteo se cancela."},
	"ERR_RAFFLE_TERMS_MISSING":              {http.StatusUnprocessableEntity, "Para publicar hay que congelar antes las bases."},
	"ERR_OPER_TERMS_MISMATCH":               {http.StatusUnprocessableEntity, "Estas no son las bases que redactó el organizador."},
	"ERR_RAFFLE_TERMS_MINIMUM_MISMATCH":     {http.StatusUnprocessableEntity, "El mínimo no es el que salió de la valoración."},
	"ERR_LEGAL_ACCEPTANCE_REQUIRED":         {http.StatusUnprocessableEntity, "Falta que el titular acepte la declaración jurada."},
	"ERR_LEGAL_SCOPE_REQUIRED":              {http.StatusUnprocessableEntity, "Ese documento se acepta para un sorteo concreto."},
	"ERR_LEGAL_SCOPE_FORBIDDEN":             {http.StatusUnprocessableEntity, "Ese documento no se acepta para un sorteo concreto."},
	"ERR_LEGAL_SUBJECT_MISMATCH":            {http.StatusUnprocessableEntity, "Ese documento no lo acepta quien lo envía."},
	"ERR_LEGAL_NOT_ACCEPTABLE":              {http.StatusUnprocessableEntity, "Ese documento no se acepta."},
	"ERR_ORDER_LEGAL_SNAPSHOT":              {http.StatusUnprocessableEntity, "Antes de comprar hay que aceptar los términos y el reglamento."},
	"ERR_LIMIT_CONCENTRATION":               {http.StatusUnprocessableEntity, "Esa cantidad pasa del máximo por persona en este sorteo."},
	"ERR_LIMIT_SELF_IMPOSED":                {http.StatusUnprocessableEntity, "Esa compra pasa del límite que te pusiste."},
	"ERR_PAYMENT_AMOUNT_MISMATCH":           {http.StatusUnprocessableEntity, "El importe cobrado no es el de la compra."},

	codeIdentityRequired:      {http.StatusForbidden, "Antes hay que verificar la identidad."},
	"ERR_ORDER_SELF_PURCHASE": {http.StatusForbidden, "No puedes comprar boletos de tu propio sorteo."},
	"ERR_LIMIT_SELF_EXCLUDED": {http.StatusForbidden, "Tu cuenta tiene una autoexclusión activa. No puedes comprar boletos, " +
		"pero sí ver tu historial, reclamar tus premios y disponer de tu saldo."},
	"ERR_ORDER_INTERNAL_ACCOUNT": {http.StatusForbidden, "El personal de Libox no puede comprar boletos."},

	// What the prevention rules ask for before this much is spent. The words are the ones of L3 V27, §8.2.
	"ERR_COMPLIANCE_SOURCE_DECLARATION_REQUIRED":   {http.StatusPreconditionRequired, "Para continuar, necesitamos que declares el origen de los fondos."},
	"ERR_COMPLIANCE_SOURCE_DOCUMENTATION_REQUIRED": {http.StatusPreconditionRequired, "Para continuar, necesitamos documentación que respalde el origen de los fondos."},
	"ERR_COMPLIANCE_PRIOR_APPROVAL_REQUIRED":       {http.StatusPreconditionRequired, "Esta operación requiere una revisión previa."},

	// Defects of the system: the code helps whoever reads the report, the message stays generic.
	"ERR_GUARD_EDGE_DISABLED":     {http.StatusInternalServerError, internalMessage},
	"ERR_GUARD_UNKNOWN_PREDICATE": {http.StatusInternalServerError, internalMessage},
	"ERR_GUARD_INVALID_INPUT":     {http.StatusInternalServerError, internalMessage},
	"ERR_GUARD_EVALUATION_FAILED": {http.StatusInternalServerError, internalMessage},
}

// public is the code of the contract for one that the database keeps for this service (L3 V27 §8.2).
func public(code string) string {
	if code == "ERR_ORDER_SELF_EXCLUDED" {
		return "ERR_LIMIT_SELF_EXCLUDED"
	}
	return code
}

// failureOf translates an error. Whatever it does not know is an internal error.
func failureOf(err error) failure {
	var invalid *invalidRequest
	if errors.As(err, &invalid) {
		return failure{http.StatusBadRequest, codeInvalidRequest, invalid.message}
	}
	var told *retold
	if errors.As(err, &told) {
		return told.failure
	}
	var coded *clients.Error
	if errors.As(err, &coded) {
		if better, ok := explanationOf(err); ok {
			return failure{http.StatusBadRequest, coded.Code, better}
		}
		code := public(coded.Code)
		if found, ok := rules[code]; ok {
			return failure{found.status, code, found.message}
		}
		if strings.HasPrefix(coded.Code, "ERR_RBAC_") {
			return failure{http.StatusForbidden, coded.Code, forbiddenMessage}
		}
		if strings.HasPrefix(coded.Code, "ERR_COMPLIANCE_") && strings.HasSuffix(coded.Code, "_REQUIRED") {
			return failure{http.StatusUnprocessableEntity, coded.Code, "Para seguir comprando necesitamos más información tuya."}
		}
	}
	return failure{http.StatusInternalServerError, codeInternal, internalMessage}
}
