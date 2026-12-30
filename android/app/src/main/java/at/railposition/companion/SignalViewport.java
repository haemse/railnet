package at.railposition.companion;
/** Horizontal time window, independent from Android for deterministic tests. */
public final class SignalViewport {
    public double span=120000, end=0; public boolean live=true;
    public void update(long now,long earliest) { if(live)end=now;clamp(now,earliest); }
    public void zoom(double factor,double anchor,long now,long earliest) {
        if(!Double.isFinite(factor)||factor<=0)return;
        anchor=Math.max(0,Math.min(1,anchor));double old=span;
        span=Math.max(15000,Math.min(SignalHistory.RETENTION_MS,span/factor));
        end+=(span-old)*(1-anchor);live=false;clamp(now,earliest);
    }
    public void pan(double fraction,long now,long earliest) {end+=fraction*span;live=false;clamp(now,earliest);}
    public void follow(long now) {live=true;end=now;}
    private void clamp(long now,long earliest) {end=Math.max(Math.min(now,earliest+span),Math.min(now,end));}
}
