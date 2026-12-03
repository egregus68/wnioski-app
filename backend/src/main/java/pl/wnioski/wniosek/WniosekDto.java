package pl.wnioski.wniosek;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

/** Wniosek w postaci zwracanej przez API. */
public record WniosekDto(
        String id,
        String numer,
        TypWniosku typ,
        String tytul,
        String opis,
        Priorytet priorytet,
        Wnioskodawca wnioskodawca,
        BigDecimal kwota,
        LocalDate dataOd,
        LocalDate dataDo,
        List<String> zalaczniki,
        StatusWniosku status,
        Autor autor,
        Instant utworzono,
        Instant zaktualizowano,
        List<Historia> historia) {

    public record Autor(String login, String imieNazwisko) {}

    public record Historia(Instant data, StatusWniosku status, String komentarz, String autor) {}

    static WniosekDto z(Wniosek w) {
        var d = w.dane();
        return new WniosekDto(
                w.getId(), w.getNumer(), d.typ(), d.tytul(), d.opis(), d.priorytet(), d.wnioskodawca(),
                d.kwota(), d.dataOd(), d.dataDo(), d.zalaczniki(), w.getStatus(),
                new Autor(w.getAutor().getLogin(), w.getAutor().imieNazwisko()),
                w.getUtworzono(), w.getZaktualizowano(),
                w.getHistoria().stream()
                        .map(h -> new Historia(h.getData(), h.getStatus(), h.getKomentarz(), h.getAutor()))
                        .toList());
    }
}
