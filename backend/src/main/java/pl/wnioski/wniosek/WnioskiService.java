package pl.wnioski.wniosek;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.util.List;
import java.util.Locale;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import pl.wnioski.blad.BladApi;
import pl.wnioski.uzytkownik.BiezacyUzytkownik;
import pl.wnioski.uzytkownik.Uzytkownik;
import pl.wnioski.uzytkownik.UzytkownicyService;

@Service
public class WnioskiService {

    private static final ZoneId STREFA = ZoneId.of("Europe/Warsaw");

    private final WniosekRepository repo;
    private final UzytkownicyService uzytkownicy;
    private final WalidatorWniosku walidator;
    private final Clock zegar;

    public WnioskiService(
            WniosekRepository repo, UzytkownicyService uzytkownicy, WalidatorWniosku walidator, Clock zegar) {
        this.repo = repo;
        this.uzytkownicy = uzytkownicy;
        this.walidator = walidator;
        this.zegar = zegar;
    }

    @Transactional(readOnly = true)
    public List<WniosekDto> lista(BiezacyUzytkownik ja, StatusWniosku status, TypWniosku typ, String q) {
        String fraza = q == null || q.isBlank() ? null : "%" + q.trim().toLowerCase(Locale.ROOT) + "%";
        return repo.widoczne(ja.id(), ja.rola().rozpatruje(), status, typ, fraza).stream()
                .map(WniosekDto::z)
                .toList();
    }

    @Transactional(readOnly = true)
    public WniosekDto pobierz(BiezacyUzytkownik ja, String id) {
        return WniosekDto.z(widoczny(ja, id));
    }

    /** Synchronizacja zapewnia unikalne, kolejne numery przy równoległych zapisach (jedna instancja). */
    @Transactional
    public synchronized WniosekDto utworz(BiezacyUzytkownik ja, Zadania.Zapis z) {
        var dane = walidator.sprawdz(z.dane(), z.zlozenie());
        Uzytkownik autor = uzytkownicy.znajdz(ja.login());
        Instant teraz = zegar.instant();
        int rok = teraz.atZone(STREFA).getYear();
        var status = z.zlozenie() ? StatusWniosku.ZLOZONY : StatusWniosku.SZKIC;
        var w = new Wniosek(rok, repo.ostatniNumer(rok) + 1, autor, dane, status, teraz);
        w.dodajHistorie(z.zlozenie() ? "Wniosek złożony" : "Utworzono szkic", autor.imieNazwisko(), teraz);
        return WniosekDto.z(repo.saveAndFlush(w));
    }

    @Transactional
    public WniosekDto aktualizuj(BiezacyUzytkownik ja, String id, Zadania.Zapis z) {
        var w = wlasnySzkic(ja, id, "Edytować");
        var dane = walidator.sprawdz(z.dane(), z.zlozenie());
        Instant teraz = zegar.instant();
        w.ustawDane(dane, teraz);
        if (z.zlozenie()) w.zmienStatus(StatusWniosku.ZLOZONY, "Wniosek złożony", imieNazwisko(ja), teraz);
        return WniosekDto.z(repo.saveAndFlush(w));
    }

    @Transactional
    public WniosekDto zmienStatus(BiezacyUzytkownik ja, String id, Zadania.ZmianaStatusu z) {
        if (z.status() == null) throw BladApi.walidacja("Podaj status.", List.of());
        var w = widoczny(ja, id);
        if (!Slowniki.PRZEJSCIA.get(w.getStatus()).contains(z.status()))
            throw BladApi.konflikt("Niedozwolona zmiana statusu: %s → %s."
                    .formatted(w.getStatus().kod(), z.status().kod()));

        boolean autor = w.getAutor().getId().equals(ja.id());
        if (z.status() == StatusWniosku.ZLOZONY) {
            if (!autor) throw BladApi.brakUprawnien("Złożyć wniosek może tylko jego autor.");
            walidator.sprawdz(w.dane(), true);
        } else {
            if (!ja.rola().rozpatruje()) throw BladApi.brakUprawnien("Nie masz uprawnień do rozpatrywania wniosków.");
            if (autor) throw BladApi.brakUprawnien("Nie możesz rozpatrywać własnego wniosku.");
        }
        String komentarz = z.komentarz() == null || z.komentarz().isBlank()
                ? "Zmiana statusu"
                : z.komentarz().trim();
        if (komentarz.length() > 1000) throw BladApi.walidacja("Komentarz może mieć najwyżej 1000 znaków.", List.of());
        w.zmienStatus(z.status(), komentarz, imieNazwisko(ja), zegar.instant());
        return WniosekDto.z(repo.saveAndFlush(w));
    }

    @Transactional
    public void usun(BiezacyUzytkownik ja, String id) {
        repo.delete(wlasnySzkic(ja, id, "Usunąć"));
    }

    private Wniosek widoczny(BiezacyUzytkownik ja, String id) {
        return repo.findById(id)
                .filter(w -> w.getAutor().getId().equals(ja.id())
                        || (ja.rola().rozpatruje() && w.getStatus() != StatusWniosku.SZKIC))
                .orElseThrow(() -> BladApi.nieZnaleziono("Nie znaleziono wniosku."));
    }

    private Wniosek wlasnySzkic(BiezacyUzytkownik ja, String id, String czynnosc) {
        var w = widoczny(ja, id);
        if (!w.getAutor().getId().equals(ja.id()))
            throw BladApi.brakUprawnien(czynnosc + " wniosek może tylko jego autor.");
        if (w.getStatus() != StatusWniosku.SZKIC)
            throw BladApi.konflikt(czynnosc + " można tylko wnioski w statusie „Szkic”.");
        return w;
    }

    private String imieNazwisko(BiezacyUzytkownik ja) {
        return uzytkownicy.znajdz(ja.login()).imieNazwisko();
    }
}
