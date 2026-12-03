package pl.wnioski.wniosek;

/** Treści żądań API wniosków. */
public final class Zadania {

    private Zadania() {}

    /** Zapis wniosku: {@code zloz = true} składa go (pełna walidacja), inaczej zapisuje szkic. */
    public record Zapis(DaneWniosku dane, Boolean zloz) {

        public boolean zlozenie() {
            return Boolean.TRUE.equals(zloz);
        }
    }

    public record ZmianaStatusu(StatusWniosku status, String komentarz) {}
}
