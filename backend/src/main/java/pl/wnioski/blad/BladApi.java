package pl.wnioski.blad;

import java.util.List;
import org.springframework.http.HttpStatus;

/** Błąd zwracany klientowi z określonym kodem HTTP. */
public class BladApi extends RuntimeException {

    private final HttpStatus status;
    private final List<BladPola> szczegoly;

    public BladApi(HttpStatus status, String komunikat) {
        this(status, komunikat, List.of());
    }

    public BladApi(HttpStatus status, String komunikat, List<BladPola> szczegoly) {
        super(komunikat);
        this.status = status;
        this.szczegoly = szczegoly;
    }

    public static BladApi nieZnaleziono(String komunikat) {
        return new BladApi(HttpStatus.NOT_FOUND, komunikat);
    }

    public static BladApi konflikt(String komunikat) {
        return new BladApi(HttpStatus.CONFLICT, komunikat);
    }

    public static BladApi brakUprawnien(String komunikat) {
        return new BladApi(HttpStatus.FORBIDDEN, komunikat);
    }

    public static BladApi walidacja(String komunikat, List<BladPola> szczegoly) {
        return new BladApi(HttpStatus.BAD_REQUEST, komunikat, szczegoly);
    }

    public HttpStatus getStatus() {
        return status;
    }

    public List<BladPola> getSzczegoly() {
        return szczegoly;
    }
}
