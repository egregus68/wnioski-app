package pl.wnioski.wniosek;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonValue;

/** Typ wniosku. */
public enum TypWniosku implements KodowanyEnum {
    URLOP("urlop"), ZWROT_KOSZTOW("zwrot-kosztow"), SPRZET("sprzet"), SZKOLENIE("szkolenie"), INNY("inny");

    private final String kod;

    TypWniosku(String kod) {
        this.kod = kod;
    }

    @Override
    @JsonValue
    public String kod() {
        return kod;
    }

    @JsonCreator
    public static TypWniosku zKodu(String kod) {
        return KodowanyEnum.zKodu(TypWniosku.class, kod);
    }
}
