package pl.wnioski.uzytkownik;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

@Entity
@Table(name = "uzytkownicy")
public class Uzytkownik {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, unique = true, length = 50)
    private String login;

    @Column(nullable = false)
    private String haslo;

    @Column(nullable = false, length = 100)
    private String imie;

    @Column(nullable = false, length = 100)
    private String nazwisko;

    @Column(nullable = false, length = 200)
    private String email;

    @Column(length = 50)
    private String dzial;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private Rola rola;

    @Column(nullable = false)
    private boolean aktywny = true;

    protected Uzytkownik() {}

    public Uzytkownik(String login, String haslo, String imie, String nazwisko, String email, String dzial, Rola rola) {
        this.login = login;
        this.haslo = haslo;
        this.imie = imie;
        this.nazwisko = nazwisko;
        this.email = email;
        this.dzial = dzial;
        this.rola = rola;
    }

    public Long getId() { return id; }
    public String getLogin() { return login; }
    public String getHaslo() { return haslo; }
    public String getImie() { return imie; }
    public String getNazwisko() { return nazwisko; }
    public String getEmail() { return email; }
    public String getDzial() { return dzial; }
    public Rola getRola() { return rola; }
    public boolean isAktywny() { return aktywny; }

    public String imieNazwisko() {
        return imie + " " + nazwisko;
    }

    public void setHaslo(String haslo) { this.haslo = haslo; }
    public void setRola(Rola rola) { this.rola = rola; }
    public void setAktywny(boolean aktywny) { this.aktywny = aktywny; }
}
