package pl.wnioski.wniosek;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;

@Embeddable
public record Wnioskodawca(
        @Column(name = "wn_imie", length = 100) String imie,
        @Column(name = "wn_nazwisko", length = 100) String nazwisko,
        @Column(name = "wn_email", length = 200) String email,
        @Column(name = "wn_telefon", length = 30) String telefon,
        @Column(name = "wn_dzial", length = 50) String dzial) {

    public static final Wnioskodawca PUSTY = new Wnioskodawca("", "", "", "", "");
}
