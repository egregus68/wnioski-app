package pl.wnioski.uzytkownik;

import java.util.List;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.userdetails.UserDetails;

/** Zalogowany użytkownik przechowywany w sesji. */
public record BiezacyUzytkownik(Long id, String login, String haslo, Rola rola, boolean aktywny)
        implements UserDetails {

    public static BiezacyUzytkownik z(Uzytkownik u) {
        return new BiezacyUzytkownik(u.getId(), u.getLogin(), u.getHaslo(), u.getRola(), u.isAktywny());
    }

    @Override
    public List<? extends GrantedAuthority> getAuthorities() {
        return List.of(new SimpleGrantedAuthority(rola.authority()));
    }

    @Override
    public String getPassword() {
        return haslo;
    }

    @Override
    public String getUsername() {
        return login;
    }

    @Override
    public boolean isEnabled() {
        return aktywny;
    }

    /** Nie przechowujemy skrótu hasła w sesji ani w logach. */
    @Override
    public String toString() {
        return "BiezacyUzytkownik[login=" + login + ", rola=" + rola + "]";
    }
}
