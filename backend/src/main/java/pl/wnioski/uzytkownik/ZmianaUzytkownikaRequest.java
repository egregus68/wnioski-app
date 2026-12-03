package pl.wnioski.uzytkownik;

/** Częściowa zmiana użytkownika; pola równe null pozostają bez zmian. */
public record ZmianaUzytkownikaRequest(Rola rola, Boolean aktywny, String haslo) {}
