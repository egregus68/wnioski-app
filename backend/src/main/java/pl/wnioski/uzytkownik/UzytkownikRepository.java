package pl.wnioski.uzytkownik;

import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface UzytkownikRepository extends JpaRepository<Uzytkownik, Long> {

    Optional<Uzytkownik> findByLogin(String login);

    boolean existsByLogin(String login);

    List<Uzytkownik> findAllByOrderByNazwiskoAscImieAsc();

    long countByRolaAndAktywnyTrue(Rola rola);
}
