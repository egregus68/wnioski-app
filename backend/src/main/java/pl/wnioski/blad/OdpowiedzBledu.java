package pl.wnioski.blad;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.util.List;

/** Treść odpowiedzi z błędem zwracana przez API. */
@JsonInclude(JsonInclude.Include.NON_EMPTY)
public record OdpowiedzBledu(String blad, List<BladPola> szczegoly) {

    public OdpowiedzBledu(String blad) {
        this(blad, List.of());
    }
}
