package app.irlaround.api.events;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.Currency;
import java.util.Map;
import app.irlaround.api.model.Dtos.Price;

/** Human price labels: Free, ₹499, ₹499 – ₹1,499, ₹499 onwards (and Hindi equivalents). */
public final class PriceLabels {
    private static final Map<String, String> SYMBOLS = Map.of("INR", "₹", "USD", "$", "EUR", "€", "GBP", "£", "JPY", "¥",
            "SGD", "S$", "AUD", "A$", "CAD", "C$");

    private PriceLabels() { }

    public static Price of(boolean free, BigDecimal min, BigDecimal max, String currency, String lang) {
        String code = currency == null ? "INR" : currency.strip().toUpperCase();
        boolean hindi = "hi".equals(lang);
        boolean zero = (min == null || min.signum() == 0) && (max == null || max.signum() == 0);
        if (free || (min != null && zero)) return new Price(true, null, null, code, hindi ? "मुफ़्त" : "Free");
        if (min == null && max == null) return new Price(false, null, null, code, hindi ? "कीमत उपलब्ध नहीं" : "Price not listed");
        String label;
        if (min != null && max == null) label = hindi ? money(min, code) + " से शुरू" : money(min, code) + " onwards";
        else if (min == null) label = hindi ? money(max, code) + " तक" : "Up to " + money(max, code);
        else if (min.compareTo(max) == 0) label = money(min, code);
        else label = money(min, code) + " – " + money(max, code);
        return new Price(false, min, max, code, label);
    }

    public static String money(BigDecimal amount, String currency) {
        BigDecimal rounded = amount.setScale(2, RoundingMode.HALF_UP);
        boolean whole = rounded.stripTrailingZeros().scale() <= 0;
        String plain = (whole ? rounded.setScale(0, RoundingMode.HALF_UP) : rounded).abs().toPlainString();
        int dot = plain.indexOf('.');
        String integer = dot < 0 ? plain : plain.substring(0, dot);
        String fraction = dot < 0 ? "" : plain.substring(dot);
        return symbol(currency) + group(integer, "INR".equals(currency)) + fraction;
    }

    private static String symbol(String code) {
        String known = SYMBOLS.get(code);
        if (known != null) return known;
        try {
            String symbol = Currency.getInstance(code).getSymbol(java.util.Locale.ENGLISH);
            return symbol.equals(code) ? code + " " : symbol;
        } catch (IllegalArgumentException e) {
            return code + " ";
        }
    }

    /** Western grouping (1,234,567) or Indian grouping (12,34,567). */
    static String group(String digits, boolean indian) {
        if (digits.length() <= 3) return digits;
        StringBuilder out = new StringBuilder();
        String head = digits.substring(0, digits.length() - 3);
        String tail = digits.substring(digits.length() - 3);
        int size = indian ? 2 : 3;
        int first = head.length() % size;
        if (first > 0) out.append(head, 0, first);
        for (int i = first; i < head.length(); i += size) {
            if (out.length() > 0) out.append(',');
            out.append(head, i, i + size);
        }
        return out.append(',').append(tail).toString();
    }
}
