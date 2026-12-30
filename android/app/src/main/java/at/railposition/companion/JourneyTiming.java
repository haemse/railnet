package at.railposition.companion;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/** The Mac owns journey start time. A monotonic anchor avoids phone clock offsets. */
public final class JourneyTiming {
    private final long startedAtMs, serverAtMs, receivedElapsedMs;
    public JourneyTiming(long startedAtMs, long serverAtMs, long receivedElapsedMs) {
        this.startedAtMs=startedAtMs;
        this.serverAtMs=serverAtMs;
        this.receivedElapsedMs=receivedElapsedMs;
    }
    public boolean available() { return startedAtMs>0&&serverAtMs>=startedAtMs; }
    public long elapsedMs(long nowElapsedMs) {
        return available()?serverAtMs-startedAtMs+Math.max(0,nowElapsedMs-receivedElapsedMs):0;
    }
    public String startLabel() {
        return new SimpleDateFormat("dd.MM. · HH:mm",Locale.GERMAN).format(new Date(startedAtMs));
    }
    public static String duration(long ms) {
        long seconds=Math.max(0,ms)/1000;
        return String.format(Locale.ROOT,"%02d:%02d:%02d",seconds/3600,seconds/60%60,seconds%60);
    }
}
