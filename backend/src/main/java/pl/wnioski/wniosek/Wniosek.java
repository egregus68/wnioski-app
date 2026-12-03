package pl.wnioski.wniosek;

import jakarta.persistence.CollectionTable;
import jakarta.persistence.Column;
import jakarta.persistence.Convert;
import jakarta.persistence.ElementCollection;
import jakarta.persistence.Embedded;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.OneToMany;
import jakarta.persistence.OrderBy;
import jakarta.persistence.OrderColumn;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import jakarta.persistence.CascadeType;
import pl.wnioski.uzytkownik.Uzytkownik;

@Entity
@Table(name = "wnioski", uniqueConstraints = @UniqueConstraint(columnNames = {"rok", "nr"}))
public class Wniosek {

    @Id
    @Column(length = 36)
    private String id;

    @Column(nullable = false, unique = true, length = 20)
    private String numer;

    @Column(nullable = false)
    private int rok;

    @Column(nullable = false)
    private int nr;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "autor_id")
    private Uzytkownik autor;

    @Convert(converter = Konwertery.Status.class)
    @Column(nullable = false, length = 20)
    private StatusWniosku status;

    @Convert(converter = Konwertery.Typ.class)
    @Column(nullable = false, length = 20)
    private TypWniosku typ;

    @Column(nullable = false, length = 120)
    private String tytul;

    @Column(nullable = false, length = 2000)
    private String opis;

    @Convert(converter = Konwertery.Prio.class)
    @Column(nullable = false, length = 20)
    private Priorytet priorytet;

    @Embedded
    private Wnioskodawca wnioskodawca;

    @Column(precision = 12, scale = 2)
    private BigDecimal kwota;

    private LocalDate dataOd;
    private LocalDate dataDo;

    @ElementCollection
    @CollectionTable(name = "zalaczniki", joinColumns = @JoinColumn(name = "wniosek_id"))
    @OrderColumn(name = "kolejnosc")
    @Column(name = "nazwa", length = 255)
    private List<String> zalaczniki = new ArrayList<>();

    @OneToMany(mappedBy = "wniosek", cascade = CascadeType.ALL, orphanRemoval = true)
    @OrderBy("id")
    private List<WpisHistorii> historia = new ArrayList<>();

    @Column(nullable = false)
    private Instant utworzono;

    @Column(nullable = false)
    private Instant zaktualizowano;

    protected Wniosek() {}

    Wniosek(int rok, int nr, Uzytkownik autor, DaneWniosku dane, StatusWniosku status, Instant teraz) {
        this.id = UUID.randomUUID().toString();
        this.rok = rok;
        this.nr = nr;
        this.numer = "WN/%04d/%d".formatted(nr, rok);
        this.autor = autor;
        this.status = status;
        this.utworzono = teraz;
        ustawDane(dane, teraz);
    }

    void ustawDane(DaneWniosku d, Instant teraz) {
        this.typ = d.typ();
        this.tytul = d.tytul();
        this.opis = d.opis();
        this.priorytet = d.priorytet();
        this.wnioskodawca = d.wnioskodawca();
        this.kwota = d.kwota();
        this.dataOd = d.dataOd();
        this.dataDo = d.dataDo();
        this.zalaczniki.clear();
        this.zalaczniki.addAll(d.zalaczniki());
        this.zaktualizowano = teraz;
    }

    void zmienStatus(StatusWniosku status, String komentarz, String kto, Instant teraz) {
        this.status = status;
        this.zaktualizowano = teraz;
        dodajHistorie(komentarz, kto, teraz);
    }

    void dodajHistorie(String komentarz, String kto, Instant teraz) {
        historia.add(new WpisHistorii(this, teraz, status, komentarz, kto));
    }

    DaneWniosku dane() {
        return new DaneWniosku(typ, tytul, opis, priorytet, wnioskodawca, kwota, dataOd, dataDo, List.copyOf(zalaczniki));
    }

    public String getId() { return id; }
    public String getNumer() { return numer; }
    public Uzytkownik getAutor() { return autor; }
    public StatusWniosku getStatus() { return status; }
    public Instant getUtworzono() { return utworzono; }
    public Instant getZaktualizowano() { return zaktualizowano; }
    public List<WpisHistorii> getHistoria() { return historia; }
}
