package pl.wnioski.wniosek;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonValue;

/** Status wniosku w obiegu. */
public enum StatusWniosku implements KodowanyEnum {
    SZKIC("szkic"), ZLOZONY("zlozony"), W_REALIZACJI("w-realizacji"), ZAAKCEPTOWANY("zaakceptowany"), ODRZUCONY("odrzucony");

    private final String kod;

    StatusWniosku(String kod) {
        this.kod = kod;
    }

    @Override
    @JsonValue
    public String kod() {
        return kod;
    }

    @JsonCreator
    public static StatusWniosku zKodu(String kod) {
        return KodowanyEnum.zKodu(StatusWniosku.class, kod);
    }
}
