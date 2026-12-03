package pl.wnioski.wniosek;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import java.util.regex.Pattern;
import org.springframework.stereotype.Component;
import pl.wnioski.blad.BladApi;
import pl.wnioski.blad.BladPola;

/**
 * Normalizuje i sprawdza dane wniosku. Szkic wymaga tylko typu i tytułu (pozostałe pola muszą mieć
 * poprawny format), złożenie wymaga kompletu danych zależnego od typu wniosku.
 */
@Component
public class WalidatorWniosku {

    private static final Pattern EMAIL = Pattern.compile("^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$");
    private static final Pattern TELEFON = Pattern.compile("^(\\+48)?\\d{9}$");
    private static final BigDecimal MAX_KWOTA = new BigDecimal("999999999.99");

    /** Zwraca znormalizowane dane lub rzuca {@link BladApi} z listą błędów. */
    public DaneWniosku sprawdz(DaneWniosku wejscie, boolean zlozenie) {
        if (wejscie == null) throw BladApi.walidacja("Brak danych wniosku.", List.of());
        var d = normalizuj(wejscie);
        var bledy = new ArrayList<BladPola>();
        sprawdzFormat(d, bledy);
        if (zlozenie) sprawdzKompletnosc(d, bledy);
        if (!bledy.isEmpty()) throw BladApi.walidacja("Formularz zawiera błędy.", bledy);
        return d;
    }

    private DaneWniosku normalizuj(DaneWniosku d) {
        var typ = d.typ();
        var w = Objects.requireNonNullElse(d.wnioskodawca(), Wnioskodawca.PUSTY);
        boolean zKwota = typ != null && Slowniki.TYPY_Z_KWOTA.contains(typ);
        boolean zOkresem = typ != null && Slowniki.TYPY_Z_OKRESEM.contains(typ);
        return new DaneWniosku(
                typ,
                przytnij(d.tytul()),
                przytnij(d.opis()),
                Objects.requireNonNullElse(d.priorytet(), Priorytet.NORMALNY),
                new Wnioskodawca(przytnij(w.imie()), przytnij(w.nazwisko()), przytnij(w.email()),
                        przytnij(w.telefon()), przytnij(w.dzial())),
                zKwota ? d.kwota() : null,
                zOkresem ? d.dataOd() : null,
                zOkresem ? d.dataDo() : null,
                d.zalaczniki() == null ? List.of()
                        : d.zalaczniki().stream().map(WalidatorWniosku::przytnij).filter(s -> !s.isEmpty()).toList());
    }

    private void sprawdzFormat(DaneWniosku d, List<BladPola> b) {
        if (d.typ() == null) b.add(new BladPola("typ", "Wybierz typ wniosku."));
        if (d.tytul().length() < 5) b.add(new BladPola("tytul", "Tytuł musi mieć co najmniej 5 znaków."));
        maks(b, "tytul", d.tytul(), 120);
        maks(b, "opis", d.opis(), 2000);
        var w = d.wnioskodawca();
        maks(b, "wnioskodawca.imie", w.imie(), 100);
        maks(b, "wnioskodawca.nazwisko", w.nazwisko(), 100);
        maks(b, "wnioskodawca.email", w.email(), 200);
        maks(b, "wnioskodawca.telefon", w.telefon(), 30);
        if (!w.dzial().isEmpty() && !Slowniki.DZIALY.contains(w.dzial()))
            b.add(new BladPola("wnioskodawca.dzial", "Nieznany dział."));
        if (d.kwota() != null) {
            if (d.kwota().signum() < 0) b.add(new BladPola("kwota", "Kwota nie może być ujemna."));
            else if (d.kwota().compareTo(MAX_KWOTA) > 0) b.add(new BladPola("kwota", "Kwota jest zbyt duża."));
            else if (d.kwota().stripTrailingZeros().scale() > 2)
                b.add(new BladPola("kwota", "Kwota może mieć najwyżej 2 miejsca po przecinku."));
        }
        if (d.zalaczniki().size() > 20) b.add(new BladPola("zalaczniki", "Maksymalnie 20 załączników."));
        for (int i = 0; i < d.zalaczniki().size(); i++) maks(b, "zalaczniki." + i, d.zalaczniki().get(i), 255);
    }

    private void sprawdzKompletnosc(DaneWniosku d, List<BladPola> b) {
        var w = d.wnioskodawca();
        if (d.opis().length() < 20) b.add(new BladPola("opis", "Opis musi mieć co najmniej 20 znaków."));
        if (w.imie().isEmpty()) b.add(new BladPola("wnioskodawca.imie", "Imię jest wymagane."));
        if (w.nazwisko().isEmpty()) b.add(new BladPola("wnioskodawca.nazwisko", "Nazwisko jest wymagane."));
        if (!EMAIL.matcher(w.email()).matches())
            b.add(new BladPola("wnioskodawca.email", "Niepoprawny adres e-mail."));
        if (!w.telefon().isEmpty() && !TELEFON.matcher(w.telefon().replaceAll("[\\s-]", "")).matches())
            b.add(new BladPola("wnioskodawca.telefon", "Podaj 9-cyfrowy numer (opcjonalnie z +48)."));
        if (w.dzial().isEmpty()) b.add(new BladPola("wnioskodawca.dzial", "Wybierz dział."));
        if (d.typ() == null) return;
        if (Slowniki.TYPY_Z_KWOTA.contains(d.typ()) && (d.kwota() == null || d.kwota().signum() <= 0))
            b.add(new BladPola("kwota", "Podaj kwotę większą od zera."));
        if (Slowniki.TYPY_Z_OKRESEM.contains(d.typ())) {
            if (d.dataOd() == null) b.add(new BladPola("dataOd", "Podaj datę początkową."));
            if (d.dataDo() == null) b.add(new BladPola("dataDo", "Podaj datę końcową."));
            if (d.dataOd() != null && d.dataDo() != null && d.dataDo().isBefore(d.dataOd()))
                b.add(new BladPola("dataDo", "Data końcowa nie może być wcześniejsza niż początkowa."));
        }
    }

    private static void maks(List<BladPola> b, String pole, String wartosc, int max) {
        if (wartosc.length() > max) b.add(new BladPola(pole, "Maksymalnie " + max + " znaków."));
    }

    private static String przytnij(String s) {
        return s == null ? "" : s.trim();
    }
}
