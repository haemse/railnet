package at.railposition.companion;

import java.util.ArrayList;
import java.util.List;

/** Local, bounded RAM history; timestamps use elapsedRealtime, never GPS. */
public final class SignalHistory {
    public static final long RETENTION_MS = 60 * 60 * 1000;
    public static final class Sample {
        public final long at; public final int dbm;
        Sample(long at, int dbm) { this.at=at; this.dbm=dbm; }
    }
    public static final class Event {
        public final long at; public final boolean connected; public final String label;
        Event(long at, boolean connected, String label) { this.at=at; this.connected=connected; this.label=label; }
    }
    public static final class Mark {
        public final long at; public final int dbm, number; public final String label;
        Mark(long at, int dbm, int number, String label) { this.at=at; this.dbm=dbm; this.number=number; this.label=label; }
    }
    public static final class Snapshot {
        public final List<Sample> samples; public final List<Event> events; public final List<Mark> marks;
        Snapshot(List<Sample> s,List<Event> e,List<Mark> m) { samples=s; events=e; marks=m; }
        public long earliest(long now) {
            long t=now;
            if(!samples.isEmpty())t=Math.min(t,samples.get(0).at);
            if(!events.isEmpty())t=Math.min(t,events.get(0).at);
            if(!marks.isEmpty())t=Math.min(t,marks.get(0).at);
            return Math.max(now-RETENTION_MS,t);
        }
        public boolean joins(Sample a, Sample b) {
            if(b.at-a.at>10000 || b.at<=a.at)return false;
            for(Event e:events)if(!e.connected && e.at>=a.at && e.at<=b.at)return false;
            return true;
        }
    }
    private final ArrayList<Sample> samples=new ArrayList<>();
    private final ArrayList<Event> events=new ArrayList<>();
    private final ArrayList<Mark> marks=new ArrayList<>();
    private String notebook=""; private Boolean connected=null; private int nextMark=1;
    public synchronized void selectNotebook(String id) {
        if(notebook.equals(id))return;
        notebook=id; samples.clear();events.clear();marks.clear();connected=null;nextMark=1;
    }
    public synchronized void sample(long at,int dbm) {
        if(dbm< -120 || dbm>=0)return;
        if(!samples.isEmpty()&&at<=samples.get(samples.size()-1).at)return;
        samples.add(new Sample(at,dbm)); trim(at);
    }
    public synchronized void connection(long at,boolean up,String label) {
        if(connected!=null&&connected==up)return;
        // An initial unsuccessful search is not a connection interruption.
        if(connected==null&&!up)return;
        connected=up;events.add(new Event(at,up,label));trim(at);
    }
    public synchronized Mark mark(long at,int dbm,String label,long now) {
        if(at<=0||now-at>10000||at>now||dbm< -120||dbm>=0)return null;
        String name=label==null?"":label.trim();if(name.length()>60)name=name.substring(0,60);
        Mark m=new Mark(at,dbm,nextMark++,name.isEmpty()?"Vergleichspunkt":name);
        marks.add(m);trim(now);return m;
    }
    public synchronized Snapshot snapshot(long now) {
        trim(now);return new Snapshot(new ArrayList<>(samples),new ArrayList<>(events),new ArrayList<>(marks));
    }
    private void trim(long now) {
        long cutoff=now-RETENTION_MS;
        while(!samples.isEmpty()&&(samples.get(0).at<cutoff||samples.size()>2400))samples.remove(0);
        // Keep the preceding connection state so a prolonged outage remains visible.
        while(events.size()>1&&(events.get(1).at<cutoff||events.size()>600))events.remove(0);
        while(!marks.isEmpty()&&(marks.get(0).at<cutoff||marks.size()>60))marks.remove(0);
    }
}
