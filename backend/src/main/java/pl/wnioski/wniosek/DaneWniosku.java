package pl.wnioski.wniosek;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

/** Dane wniosku wprowadzane w formularzu. */
public record DaneWniosku(
        TypWniosku typ,
        String tytul,
        String opis,
        Priorytet priorytet,
        Wnioskodawca wnioskodawca,
        BigDecimal kwota,
        LocalDate dataOd,
        LocalDate dataDo,
        List<String> zalaczniki) {}
