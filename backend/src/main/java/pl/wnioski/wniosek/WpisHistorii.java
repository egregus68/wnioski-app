package pl.wnioski.wniosek;

import jakarta.persistence.Column;
import jakarta.persistence.Convert;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import java.time.Instant;

@Entity
@Table(name = "historia")
public class WpisHistorii {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "wniosek_id")
    private Wniosek wniosek;

    @Column(nullable = false)
    private Instant data;

    @Convert(converter = Konwertery.Status.class)
    @Column(nullable = false, length = 20)
    private StatusWniosku status;

    @Column(nullable = false, length = 1000)
    private String komentarz;

    /** Imię i nazwisko osoby, która dokonała zmiany. */
    @Column(nullable = false, length = 200)
    private String autor;

    protected WpisHistorii() {}

    WpisHistorii(Wniosek wniosek, Instant data, StatusWniosku status, String komentarz, String autor) {
        this.wniosek = wniosek;
        this.data = data;
        this.status = status;
        this.komentarz = komentarz;
        this.autor = autor;
    }

    public Instant getData() { return data; }
    public StatusWniosku getStatus() { return status; }
    public String getKomentarz() { return komentarz; }
    public String getAutor() { return autor; }
}
