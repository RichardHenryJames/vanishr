package app.irlaround.api.demo;

import java.awt.BasicStroke;
import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import javax.imageio.ImageIO;
import app.irlaround.api.common.Db;
import app.irlaround.api.common.Text;
import app.irlaround.api.media.MediaController;
import app.irlaround.api.security.Tokens;
import app.irlaround.api.spi.Spi;
import app.irlaround.api.users.Users;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Thirty-odd clearly fake people for development and demos (usernames demo.*, addresses at demo.irlaround.invalid), spread over the
 * eight launch metros, including an admin and a moderator. They sign in through the normal email flow because the console mail sender is
 * active in development. Avatars are drawn here (initials on a brand-coloured square): no photographs, nothing to attribute.
 * Safe to run on every start: existing people are left as they are.
 */
@Component
public class DemoUserSeeder implements Spi.DemoSeeder {
    private static final Logger log = LoggerFactory.getLogger(DemoUserSeeder.class);

    static final List<DemoPeople.Person> PEOPLE = DemoPeople.ALL;

    private final Db db;
    private final MediaController media;
    private final ObjectMapper json;

    public DemoUserSeeder(Db db, MediaController media, ObjectMapper json) {
        this.db = db;
        this.media = media;
        this.json = json;
    }

    @Override
    public int order() {
        return 10;
    }

    @Override
    @Transactional
    public void seed() {
        String preferences;
        try {
            preferences = json.writeValueAsString(Users.defaultNotificationPreferences());
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Default preferences could not be written");
        }
        for (DemoPeople.Person person : PEOPLE) {
            UUID id = idOf(person.username());
            db.update("INSERT INTO irl.users (id, email, email_verified_at, username, display_name, role, locale, city_id, referral_code, "
                            + "adult_confirmed_at, onboarding_done_at) VALUES (:id, CAST(:email AS citext), now(), CAST(:username AS citext), :name, :role, :locale, "
                            + "(SELECT id FROM irl.cities WHERE slug = :city), :code, now(), now()) ON CONFLICT DO NOTHING",
                    Db.p("id", id, "email", person.username() + "@demo.irlaround.invalid", "username", person.username(), "name", person.name(),
                            "role", person.role(), "locale", person.locale(), "city", person.city(), "code", Text.code(8)));
            db.update("INSERT INTO irl.user_profiles (user_id, bio, instagram_handle, visibility, activity_visibility, going_visibility, show_attended) "
                            + "VALUES (:id, :bio, :ig, :vis, :act, :going, :show) ON CONFLICT (user_id) DO NOTHING",
                    Db.p("id", id, "bio", person.bio(), "ig", person.instagram(), "vis", person.visibility(), "act", person.activity(),
                            "going", person.going(), "show", person.showAttended()));
            db.update("INSERT INTO irl.user_preferences (user_id, notifications) VALUES (:id, CAST(:n AS jsonb)) ON CONFLICT (user_id) DO NOTHING",
                    Db.p("id", id, "n", preferences));
            if (db.count("SELECT count(*) FROM irl.user_interests WHERE user_id = :id", Db.p("id", id)) == 0) {
                db.batch("INSERT INTO irl.user_interests (user_id, interest_id, created_at) SELECT :id, id, clock_timestamp() FROM irl.interests WHERE id = :i",
                        person.interests().stream().map(i -> Db.p("id", id, "i", i)).toList());
            }
            avatar(id, person);
        }
        log.info("Demo people are ready ({})", PEOPLE.size());
    }

    /** Stable ids so other demo seeders can refer to a person by username. */
    public static UUID idOf(String username) {
        return UUID.nameUUIDFromBytes(("irl-demo-user:" + username).getBytes(StandardCharsets.UTF_8));
    }

    private void avatar(UUID id, DemoPeople.Person person) {
        if (db.exists("SELECT 1 FROM irl.users WHERE id = :id AND avatar_media_id IS NOT NULL", Db.p("id", id))) return;
        try {
            byte[] png = Avatars.png(person.name(), Color.decode(person.color()));
            String sha = HexFormat.of().formatHex(Tokens.sha256(png));
            UUID asset = db.one("SELECT id FROM irl.media_assets WHERE owner_id = :o AND sha256 = :s", Db.p("o", id, "s", sha), (rs, i) -> Db.uuid(rs, "id"))
                    .orElseGet(() -> {
                        try {
                            return media.store(id, png, sha, "Initials of " + person.name() + " on a coloured square", null).id();
                        } catch (IOException e) {
                            throw new IllegalStateException("Avatar could not be stored");
                        }
                    });
            db.update("UPDATE irl.media_assets SET status = 'ready' WHERE id = :a", Db.p("a", asset));
            db.update("UPDATE irl.users SET avatar_media_id = :a WHERE id = :id", Db.p("a", asset, "id", id));
        } catch (IOException | RuntimeException e) {
            log.warn("A demo avatar could not be created ({})", e.getClass().getSimpleName());
        }
    }

    /** Initials on a coloured square, drawn as strokes from a built-in 5x7 grid font so it needs no system fonts (works in any container). */
    static final class Avatars {
        private static final Map<Character, String> GLYPHS = Map.ofEntries(
                Map.entry('A', "01110,10001,10001,11111,10001,10001,10001"), Map.entry('B', "11110,10001,10001,11110,10001,10001,11110"),
                Map.entry('C', "01110,10001,10000,10000,10000,10001,01110"), Map.entry('D', "11110,10001,10001,10001,10001,10001,11110"),
                Map.entry('E', "11111,10000,10000,11110,10000,10000,11111"), Map.entry('F', "11111,10000,10000,11110,10000,10000,10000"),
                Map.entry('G', "01110,10001,10000,10111,10001,10001,01111"), Map.entry('H', "10001,10001,10001,11111,10001,10001,10001"),
                Map.entry('I', "01110,00100,00100,00100,00100,00100,01110"), Map.entry('J', "00111,00010,00010,00010,00010,10010,01100"),
                Map.entry('K', "10001,10010,10100,11000,10100,10010,10001"), Map.entry('L', "10000,10000,10000,10000,10000,10000,11111"),
                Map.entry('M', "10001,11011,10101,10101,10001,10001,10001"), Map.entry('N', "10001,11001,10101,10011,10001,10001,10001"),
                Map.entry('O', "01110,10001,10001,10001,10001,10001,01110"), Map.entry('P', "11110,10001,10001,11110,10000,10000,10000"),
                Map.entry('Q', "01110,10001,10001,10001,10101,10010,01101"), Map.entry('R', "11110,10001,10001,11110,10100,10010,10001"),
                Map.entry('S', "01111,10000,10000,01110,00001,00001,11110"), Map.entry('T', "11111,00100,00100,00100,00100,00100,00100"),
                Map.entry('U', "10001,10001,10001,10001,10001,10001,01110"), Map.entry('V', "10001,10001,10001,10001,10001,01010,00100"),
                Map.entry('W', "10001,10001,10001,10101,10101,11011,10001"), Map.entry('X', "10001,10001,01010,00100,01010,10001,10001"),
                Map.entry('Y', "10001,10001,01010,00100,00100,00100,00100"), Map.entry('Z', "11111,00001,00010,00100,01000,10000,11111"));
        private static final int SIZE = 512;
        private static final int CELL = 36;
        private static final Color LIME = new Color(0xB8F36B);
        private static final Color IVORY = new Color(0xF4F1EA);
        private static final Color MIDNIGHT = new Color(0x171A2C);

        private Avatars() { }

        static String initials(String name) {
            StringBuilder out = new StringBuilder();
            for (String word : name.split("[\\s.]+")) {
                char first = word.isEmpty() ? ' ' : Character.toUpperCase(word.charAt(0));
                if (GLYPHS.containsKey(first)) out.append(first);
                if (out.length() == 2) break;
            }
            return out.length() == 0 ? "I" : out.toString();
        }

        static byte[] png(String name, Color background) throws IOException {
            String initials = initials(name);
            BufferedImage image = new BufferedImage(SIZE, SIZE, BufferedImage.TYPE_INT_RGB);
            boolean light = (background.getRed() * 299 + background.getGreen() * 587 + background.getBlue() * 114) / 1000 > 150;
            int width = initials.length() * 5 * CELL + (initials.length() - 1) * CELL;
            int left = (SIZE - width) / 2;
            int top = (SIZE - 7 * CELL) / 2 - 16;
            Graphics2D g = image.createGraphics();
            try {
                g.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
                g.setColor(background);
                g.fillRect(0, 0, SIZE, SIZE);
                g.setColor(LIME);
                g.fillRect(0, SIZE - 28, SIZE, 28);
                g.setColor(light ? MIDNIGHT : IVORY);
                g.setStroke(new BasicStroke(CELL, BasicStroke.CAP_ROUND, BasicStroke.JOIN_ROUND));
                for (int letter = 0; letter < initials.length(); letter++) {
                    stroke(g, GLYPHS.get(initials.charAt(letter)).split(","), left + letter * 6 * CELL + CELL / 2, top + CELL / 2);
                }
            } finally {
                g.dispose();
            }
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            ImageIO.write(image, "png", out);
            return out.toByteArray();
        }

        /** Joins neighbouring lit cells with round strokes (diagonals only where no straight path does) for smooth letters. */
        private static void stroke(Graphics2D g, String[] rows, int left, int top) {
            for (int row = 0; row < 7; row++) {
                for (int column = 0; column < 5; column++) {
                    if (!lit(rows, row, column)) continue;
                    int x = left + column * CELL, y = top + row * CELL;
                    g.fillOval(x - CELL / 2, y - CELL / 2, CELL, CELL);
                    if (lit(rows, row, column + 1)) g.drawLine(x, y, x + CELL, y);
                    if (lit(rows, row + 1, column)) g.drawLine(x, y, x, y + CELL);
                    for (int side : new int[]{-1, 1}) {
                        if (lit(rows, row + 1, column + side) && !lit(rows, row, column + side) && !lit(rows, row + 1, column)) {
                            g.drawLine(x, y, x + side * CELL, y + CELL);
                        }
                    }
                }
            }
        }

        private static boolean lit(String[] rows, int row, int column) {
            return row < rows.length && column >= 0 && column < rows[row].length() && rows[row].charAt(column) == '1';
        }
    }
}
