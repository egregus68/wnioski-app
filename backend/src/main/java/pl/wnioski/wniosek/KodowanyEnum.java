package pl.wnioski.wniosek;

import java.util.Arrays;

/** Enum zapisywany w JSON jako czytelny kod, np. {@code "w-realizacji"}. */
public interface KodowanyEnum {

    String kod();

    static <E extends Enum<E> & KodowanyEnum> E zKodu(Class<E> typ, String kod) {
        return Arrays.stream(typ.getEnumConstants())
                .filter(e -> e.kod().equals(kod))
                .findFirst()
                .orElseThrow(() -> new IllegalArgumentException("Nieznana wartość: " + kod));
    }
}
