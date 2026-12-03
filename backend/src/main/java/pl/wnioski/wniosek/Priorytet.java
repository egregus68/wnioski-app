package pl.wnioski.wniosek;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonValue;

/** Priorytet wniosku. */
public enum Priorytet implements KodowanyEnum {
    NISKI("niski"), NORMALNY("normalny"), WYSOKI("wysoki");

    private final String kod;

    Priorytet(String kod) {
        this.kod = kod;
    }

    @Override
    @JsonValue
    public String kod() {
        return kod;
    }

    @JsonCreator
    public static Priorytet zKodu(String kod) {
        return KodowanyEnum.zKodu(Priorytet.class, kod);
    }
}
