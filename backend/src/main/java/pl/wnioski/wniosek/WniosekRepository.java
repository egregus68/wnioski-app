package pl.wnioski.wniosek;

import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface WniosekRepository extends JpaRepository<Wniosek, String> {

    /**
     * Wnioski widoczne dla użytkownika: własne oraz — gdy {@code wszystkie} — złożone wnioski innych osób
     * (cudze szkice nigdy nie są widoczne).
     */
    @Query("""
            select w from Wniosek w
            where (w.autor.id = :autorId or (:wszystkie = true and w.status <> pl.wnioski.wniosek.StatusWniosku.SZKIC))
              and (:status is null or w.status = :status)
              and (:typ is null or w.typ = :typ)
              and (:fraza is null or lower(concat(w.numer, ' ', w.tytul, ' ', w.wnioskodawca.imie, ' ',
                   w.wnioskodawca.nazwisko)) like :fraza)
            order by w.zaktualizowano desc
            """)
    List<Wniosek> widoczne(
            @Param("autorId") Long autorId,
            @Param("wszystkie") boolean wszystkie,
            @Param("status") StatusWniosku status,
            @Param("typ") TypWniosku typ,
            @Param("fraza") String fraza);

    @Query("select coalesce(max(w.nr), 0) from Wniosek w where w.rok = :rok")
    int ostatniNumer(@Param("rok") int rok);
}
