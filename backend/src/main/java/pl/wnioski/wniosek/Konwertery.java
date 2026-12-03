package pl.wnioski.wniosek;

import jakarta.persistence.AttributeConverter;

/** Zapis enumów w bazie jako czytelne kody (te same co w API). */
final class Konwertery {

    private Konwertery() {}

    abstract static class Kodowany<E extends Enum<E> & KodowanyEnum> implements AttributeConverter<E, String> {
        private final Class<E> typ;

        Kodowany(Class<E> typ) {
            this.typ = typ;
        }

        @Override
        public String convertToDatabaseColumn(E e) {
            return e == null ? null : e.kod();
        }

        @Override
        public E convertToEntityAttribute(String kod) {
            return kod == null ? null : KodowanyEnum.zKodu(typ, kod);
        }
    }

    static class Status extends Kodowany<StatusWniosku> {
        Status() { super(StatusWniosku.class); }
    }

    static class Typ extends Kodowany<TypWniosku> {
        Typ() { super(TypWniosku.class); }
    }

    static class Prio extends Kodowany<Priorytet> {
        Prio() { super(Priorytet.class); }
    }
}
