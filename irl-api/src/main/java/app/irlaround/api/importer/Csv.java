package app.irlaround.api.importer;

import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import app.irlaround.api.common.ApiException;

/**
 * A small RFC 4180 reader: UTF-8 with or without a byte order mark, comma separated, fields in double quotes may contain commas,
 * line breaks and doubled quotes, any of CRLF, LF or CR ends a record, and blank lines are skipped. Nothing is evaluated: a cell
 * that starts with = + - or @ is just text, so a spreadsheet formula in an import can never run in this service.
 */
public final class Csv {
    private Csv() { }

    /** @param maxRecords stop with 413 when the file holds more records than this (header included) */
    public static List<List<String>> parse(byte[] bytes, int maxRecords) {
        String text;
        try {
            text = StandardCharsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT).onUnmappableCharacter(CodingErrorAction.REPORT)
                    .decode(ByteBuffer.wrap(bytes)).toString();
        } catch (CharacterCodingException e) {
            throw ApiException.badRequest("The file must be UTF-8 text. In Excel choose Save as, CSV UTF-8.");
        }
        if (!text.isEmpty() && text.charAt(0) == '\uFEFF') text = text.substring(1);

        List<List<String>> records = new ArrayList<>();
        List<String> row = new ArrayList<>();
        StringBuilder cell = new StringBuilder();
        boolean quoted = false, wasQuoted = false;
        int length = text.length();
        for (int i = 0; i < length; i++) {
            char c = text.charAt(i);
            if (quoted) {
                if (c == '"') {
                    if (i + 1 < length && text.charAt(i + 1) == '"') {
                        cell.append('"');
                        i++;
                    } else {
                        quoted = false;
                    }
                } else {
                    cell.append(c);
                }
                continue;
            }
            switch (c) {
                case '"' -> {
                    if (cell.length() > 0 && !cell.toString().isBlank()) throw ApiException.badRequest("A quote appears in the middle of a value. Wrap the whole value in quotes.");
                    cell.setLength(0);
                    quoted = true;
                    wasQuoted = true;
                }
                case ',' -> {
                    row.add(cell.toString());
                    cell.setLength(0);
                    wasQuoted = false;
                }
                case '\r', '\n' -> {
                    if (c == '\r' && i + 1 < length && text.charAt(i + 1) == '\n') i++;
                    finish(records, row, cell, wasQuoted);
                    row = new ArrayList<>();
                    wasQuoted = false;
                    if (records.size() > maxRecords) throw tooMany(maxRecords);
                }
                default -> cell.append(c);
            }
        }
        if (quoted) throw ApiException.badRequest("A quoted value is never closed. Check the quotes.");
        finish(records, row, cell, wasQuoted);
        if (records.size() > maxRecords) throw tooMany(maxRecords);
        return records;
    }

    private static void finish(List<List<String>> records, List<String> row, StringBuilder cell, boolean wasQuoted) {
        if (row.isEmpty() && cell.toString().isEmpty() && !wasQuoted) return;
        row.add(cell.toString());
        cell.setLength(0);
        records.add(row);
    }

    private static ApiException tooMany(int maxRecords) {
        return ApiException.tooLarge("The file has more than " + (maxRecords - 1) + " rows. Split it into smaller files.");
    }
}
