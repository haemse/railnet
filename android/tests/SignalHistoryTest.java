package at.railposition.companion;

public final class SignalHistoryTest {
    private static int checks;
    private static void check(boolean condition,String message){checks++;if(!condition)throw new AssertionError(message);}
    public static void main(String[] args){
        SignalHistory h=new SignalHistory();h.selectNotebook("a");
        h.connection(1000,false,"Initial search");check(h.snapshot(1000).events.isEmpty(),"Initial search must not be an outage");
        h.connection(2000,true,"Connected");h.connection(2500,true,"Heartbeat");
        h.sample(3000,-55);h.sample(6000,-60);h.sample(6000,-80);h.sample(7000,-127);
        SignalHistory.Snapshot s=h.snapshot(7000);
        check(s.events.size()==1,"Heartbeat is not an event");check(s.samples.size()==2,"Reject duplicate timestamps and invalid RSSI");
        check(s.joins(s.samples.get(0),s.samples.get(1)),"Continuous samples connect");
        h.connection(8000,false,"Lost");h.connection(8100,false,"Retry");h.connection(8500,true,"Back");h.sample(9000,-65);
        s=h.snapshot(9000);check(s.events.size()==3,"One loss and one recovery");check(!s.joins(s.samples.get(1),s.samples.get(2)),"Do not draw across short outages");
        h.sample(24000,-70);s=h.snapshot(24000);check(!s.joins(s.samples.get(2),s.samples.get(3)),"Measurement pause is a gap");check(s.events.size()==3,"Measurement pause does not invent an outage");
        check(h.mark(9000,-65,"old",24000)==null,"Reject stale live comparison");
        SignalHistory.Mark mark=h.mark(24000,-70,"  Wagen 6  ",25000);check(mark!=null&&mark.at==24000&&mark.label.equals("Wagen 6"),"Mark uses sample time and named position");
        s=h.snapshot(26000);s.samples.clear();check(!h.snapshot(26000).samples.isEmpty(),"Snapshots cannot mutate live data");
        h.selectNotebook("a");check(h.snapshot(26000).marks.size()==1,"Same notebook retains history");
        h.selectNotebook("b");check(h.snapshot(26000).marks.isEmpty()&&h.snapshot(26000).events.isEmpty(),"Different notebook clears unrelated data");
        h.connection(1000,true,"Connected");h.connection(2000,false,"Lost");h.sample(1500,-50);
        s=h.snapshot(SignalHistory.RETENTION_MS+5000);check(s.samples.isEmpty()&&s.events.size()==1&&!s.events.get(0).connected,"Preserve state for prolonged outage, expire samples");
        check(s.earliest(SignalHistory.RETENTION_MS+5000)==5000,"Clamp old outage to retention");
        SignalViewport v=new SignalViewport();v.update(300000,0);check(v.live&&v.end==300000,"Follow live");v.pan(-.5,300000,0);double end=v.end;v.update(303000,0);check(!v.live&&v.end==end,"Historical view stays put");
        double anchor=end-v.span*.5;v.zoom(2,.5,303000,0);check(v.end-v.span*.5==anchor,"Zoom keeps focus time fixed");
        v.zoom(1000,.5,303000,0);check(v.span==15000,"Minimum zoom window");v.pan(-100,303000,0);check(v.end-v.span==0,"Clamp oldest edge");v.pan(100,303000,0);check(v.end==303000,"Clamp future edge");
        v.zoom(.00001,.5,303000,0);check(v.span==SignalHistory.RETENTION_MS,"Maximum zoom window");v.follow(305000);v.update(310000,0);check(v.live&&v.end==310000,"Resume live");
        System.out.println(checks+" signal history / viewport checks passed");
    }
}
