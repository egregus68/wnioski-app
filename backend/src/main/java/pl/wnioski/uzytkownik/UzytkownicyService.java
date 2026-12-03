package pl.wnioski.uzytkownik;

import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import pl.wnioski.blad.BladApi;
import pl.wnioski.blad.BladPola;
import pl.wnioski.wniosek.Slowniki;

@Service
public class UzytkownicyService implements UserDetailsService {

    private static final Pattern LOGIN = Pattern.compile("^[a-z0-9._-]{3,50}$");
    private static final Pattern EMAIL = Pattern.compile("^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$");

    private final UzytkownikRepository repo;
    private final PasswordEncoder encoder;

    public UzytkownicyService(UzytkownikRepository repo, PasswordEncoder encoder) {
        this.repo = repo;
        this.encoder = encoder;
    }

    @Override
    @Transactional(readOnly = true)
    public UserDetails loadUserByUsername(String login) {
        return repo.findByLogin(login)
                .map(BiezacyUzytkownik::z)
                .orElseThrow(() -> new UsernameNotFoundException("Nieznany użytkownik"));
    }

    @Transactional(readOnly = true)
    public UzytkownikDto pobierz(String login) {
        return UzytkownikDto.z(znajdz(login));
    }

    @Transactional(readOnly = true)
    public List<UzytkownikDto> lista() {
        return repo.findAllByOrderByNazwiskoAscImieAsc().stream().map(UzytkownikDto::z).toList();
    }

    @Transactional
    public UzytkownikDto utworz(NowyUzytkownikRequest r) {
        var bledy = new ArrayList<BladPola>();
        String login = r.login() == null ? "" : r.login().trim().toLowerCase();
        if (!LOGIN.matcher(login).matches())
            bledy.add(new BladPola("login", "Login: 3–50 znaków (małe litery, cyfry, . _ -)."));
        else if (repo.existsByLogin(login)) bledy.add(new BladPola("login", "Taki login już istnieje."));
        if (r.haslo() == null || r.haslo().length() < 8 || r.haslo().length() > 100)
            bledy.add(new BladPola("haslo", "Hasło musi mieć od 8 do 100 znaków."));
        if (pusty(r.imie())) bledy.add(new BladPola("imie", "Imię jest wymagane."));
        if (pusty(r.nazwisko())) bledy.add(new BladPola("nazwisko", "Nazwisko jest wymagane."));
        if (r.email() == null || !EMAIL.matcher(r.email().trim()).matches())
            bledy.add(new BladPola("email", "Niepoprawny adres e-mail."));
        if (!pusty(r.dzial()) && !Slowniki.DZIALY.contains(r.dzial()))
            bledy.add(new BladPola("dzial", "Nieznany dział."));
        if (r.rola() == null) bledy.add(new BladPola("rola", "Wybierz rolę."));
        if (!bledy.isEmpty()) throw BladApi.walidacja("Formularz zawiera błędy.", bledy);

        var u = new Uzytkownik(login, encoder.encode(r.haslo()), r.imie().trim(), r.nazwisko().trim(),
                r.email().trim(), pusty(r.dzial()) ? null : r.dzial(), r.rola());
        return UzytkownikDto.z(repo.save(u));
    }

    @Transactional
    public UzytkownikDto zmien(String login, String zmieniajacy, ZmianaUzytkownikaRequest r) {
        var u = znajdz(login);
        boolean traciAdmina = u.getRola() == Rola.ADMIN && u.isAktywny()
                && ((r.rola() != null && r.rola() != Rola.ADMIN) || Boolean.FALSE.equals(r.aktywny()));
        if (traciAdmina && login.equals(zmieniajacy))
            throw BladApi.konflikt("Nie możesz odebrać sobie uprawnień administratora ani się dezaktywować.");
        if (traciAdmina && repo.countByRolaAndAktywnyTrue(Rola.ADMIN) <= 1)
            throw BladApi.konflikt("W systemie musi pozostać co najmniej jeden aktywny administrator.");
        if (r.rola() != null) u.setRola(r.rola());
        if (r.aktywny() != null) u.setAktywny(r.aktywny());
        if (r.haslo() != null) {
            if (r.haslo().length() < 8 || r.haslo().length() > 100)
                throw BladApi.walidacja("Formularz zawiera błędy.",
                        List.of(new BladPola("haslo", "Hasło musi mieć od 8 do 100 znaków.")));
            u.setHaslo(encoder.encode(r.haslo()));
        }
        return UzytkownikDto.z(u);
    }

    public Uzytkownik znajdz(String login) {
        return repo.findByLogin(login).orElseThrow(() -> BladApi.nieZnaleziono("Nie znaleziono użytkownika."));
    }

    private static boolean pusty(String s) {
        return s == null || s.isBlank();
    }
}
