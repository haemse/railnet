import at.railposition.companion.JourneyTiming;

public class JourneyTimingTest {
    public static void main(String[] args) {
        JourneyTiming clock=new JourneyTiming(1700000000000L,1700003600000L,9000);
        check(clock.available(),"signed start is available");
        check(clock.elapsedMs(14000)==3605000,"duration follows monotonic time, independent of phone wall clock");
        check(clock.elapsedMs(3609000)==7200000,"time continues during a pause or disconnected interval");
        JourneyTiming reconnected=new JourneyTiming(1700000000000L,1700007200000L,3609000);
        check(reconnected.elapsedMs(3610000)==7201000,"reconnection resynchronizes against the Mac");
        check(!new JourneyTiming(0,1700000000000L,1000).available(),"older Mac status has no fabricated start");
        check(!new JourneyTiming(2000,1000,0).available(),"inconsistent timestamps are hidden");
        check(JourneyTiming.duration(25*3600000L+61000).equals("25:01:01"),"no 24-hour wrap");
        System.out.println("JourneyTiming: 7 checks passed");
    }
    static void check(boolean value,String message) { if(!value) throw new AssertionError(message); }
}
