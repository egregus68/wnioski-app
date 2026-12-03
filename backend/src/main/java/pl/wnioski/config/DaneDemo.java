package pl.wnioski.config;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import pl.wnioski.uzytkownik.Rola;
import pl.wnioski.uzytkownik.Uzytkownik;
import pl.wnioski.uzytkownik.UzytkownikRepository;

/**
 * Zakłada konta demonstracyjne przy pierwszym uruchomieniu (pusta tabela użytkowników).
 * Wyłącz na produkcji: {@code app.dane-demo=false}.
 */
@Component
@ConditionalOnProperty(name = "app.dane-demo", havingValue = "true")
class DaneDemo implements ApplicationRunner {

    static final String HASLO = "Haslo123!";
    private static final Logger LOG = LoggerFactory.getLogger(DaneDemo.class);

    private final UzytkownikRepository repo;
    private final PasswordEncoder encoder;

    DaneDemo(UzytkownikRepository repo, PasswordEncoder encoder) {
        this.repo = repo;
        this.encoder = encoder;
    }

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        if (repo.count() > 0) return;
        String haslo = encoder.encode(HASLO);
        repo.save(new Uzytkownik("admin", haslo, "Adam", "Administrator", "admin@example.com", "IT", Rola.ADMIN));
        repo.save(new Uzytkownik("anna", haslo, "Anna", "Nowak", "anna.nowak@example.com", "HR", Rola.ROZPATRUJACY));
        repo.save(new Uzytkownik("jan", haslo, "Jan", "Kowalski", "jan.kowalski@example.com", "IT", Rola.WNIOSKODAWCA));
        repo.save(new Uzytkownik("ewa", haslo, "Ewa", "Wiśniewska", "ewa.wisniewska@example.com", "Finanse",
                Rola.WNIOSKODAWCA));
        LOG.warn("Utworzono konta demonstracyjne (admin, anna, jan, ewa) z hasłem {} — zmień je przed wdrożeniem!",
                HASLO);
    }
}
