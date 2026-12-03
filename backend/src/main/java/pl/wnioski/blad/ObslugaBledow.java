package pl.wnioski.blad;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.web.HttpRequestMethodNotSupportedException;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.servlet.resource.NoResourceFoundException;

@RestControllerAdvice
public class ObslugaBledow {

    private static final Logger LOG = LoggerFactory.getLogger(ObslugaBledow.class);

    @ExceptionHandler(BladApi.class)
    ResponseEntity<OdpowiedzBledu> bladApi(BladApi e) {
        return ResponseEntity.status(e.getStatus()).body(new OdpowiedzBledu(e.getMessage(), e.getSzczegoly()));
    }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    ResponseEntity<OdpowiedzBledu> nieczytelne(HttpMessageNotReadableException e) {
        return ResponseEntity.badRequest().body(new OdpowiedzBledu("Niepoprawny format danych w treści żądania."));
    }

    @ExceptionHandler({MethodArgumentTypeMismatchException.class, MissingServletRequestParameterException.class})
    ResponseEntity<OdpowiedzBledu> parametry(Exception e) {
        return ResponseEntity.badRequest().body(new OdpowiedzBledu("Niepoprawne parametry żądania."));
    }

    @ExceptionHandler(AccessDeniedException.class)
    ResponseEntity<OdpowiedzBledu> brakDostepu(AccessDeniedException e) {
        return ResponseEntity.status(HttpStatus.FORBIDDEN).body(new OdpowiedzBledu("Brak uprawnień."));
    }

    @ExceptionHandler(NoResourceFoundException.class)
    ResponseEntity<OdpowiedzBledu> brakZasobu(NoResourceFoundException e) {
        return ResponseEntity.status(HttpStatus.NOT_FOUND).body(new OdpowiedzBledu("Nie znaleziono zasobu."));
    }

    @ExceptionHandler(HttpRequestMethodNotSupportedException.class)
    ResponseEntity<OdpowiedzBledu> metoda(HttpRequestMethodNotSupportedException e) {
        return ResponseEntity.status(HttpStatus.METHOD_NOT_ALLOWED).body(new OdpowiedzBledu("Metoda niedozwolona."));
    }

    @ExceptionHandler(Exception.class)
    ResponseEntity<OdpowiedzBledu> inny(Exception e) {
        LOG.error("Nieobsłużony błąd", e);
        return ResponseEntity.internalServerError().body(new OdpowiedzBledu("Wewnętrzny błąd serwera."));
    }
}
