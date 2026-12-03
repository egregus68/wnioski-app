package pl.wnioski.uzytkownik;

/** Role użytkowników aplikacji. */
public enum Rola {
    /** Składa własne wnioski i widzi tylko je. */
    WNIOSKODAWCA,
    /** Dodatkowo widzi złożone wnioski innych osób i je rozpatruje. */
    ROZPATRUJACY,
    /** Uprawnienia rozpatrującego oraz zarządzanie użytkownikami. */
    ADMIN;

    public String authority() {
        return "ROLE_" + name();
    }

    public boolean rozpatruje() {
        return this == ROZPATRUJACY || this == ADMIN;
    }
}
