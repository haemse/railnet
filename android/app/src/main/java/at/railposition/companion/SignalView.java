package at.railposition.companion;

import android.content.Context;
import android.graphics.*;
import android.view.*;
import android.widget.Toast;
import java.text.SimpleDateFormat;
import java.util.*;

/** RSSI timeline: gaps never imply a measured weak signal or a distance. */
public final class SignalView extends View {
    private final Paint paint=new Paint(Paint.ANTI_ALIAS_FLAG);
    private final SignalViewport viewport=new SignalViewport();
    private final ScaleGestureDetector scale;
    private final GestureDetector gestures;
    private final SimpleDateFormat clock=new SimpleDateFormat("HH:mm:ss",Locale.GERMAN);
    private SignalHistory.Snapshot data=new SignalHistory().snapshot(0);
    private long now, wallOffset; private int value=-127;
    private float downX,downY; private boolean horizontal=false;
    private final float d;
    private final int ink=Color.rgb(35,72,61),green=Color.rgb(25,139,110),red=Color.rgb(183,65,55),purple=Color.rgb(126,75,166);
    public SignalView(Context c) {
        super(c);d=getResources().getDisplayMetrics().density;
        setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_YES);
        scale=new ScaleGestureDetector(c,new ScaleGestureDetector.SimpleOnScaleGestureListener(){
            @Override public boolean onScale(ScaleGestureDetector s){viewport.zoom(s.getScaleFactor(),(s.getFocusX()-left())/width(),now,data.earliest(now));invalidate();return true;}
        });
        gestures=new GestureDetector(c,new GestureDetector.SimpleOnGestureListener(){
            @Override public boolean onDown(android.view.MotionEvent e){return true;}
            @Override public boolean onScroll(android.view.MotionEvent a,android.view.MotionEvent b,float dx,float dy){if(horizontal&&!scale.isInProgress()){viewport.pan(dx/width(),now,data.earliest(now));invalidate();}return true;}
            @Override public boolean onDoubleTap(android.view.MotionEvent e){follow();return true;}
            @Override public boolean onSingleTapUp(android.view.MotionEvent e){
                performClick();if(e.getY()>bottom())return true;
                for(SignalHistory.Mark m:data.marks)if(Math.abs(x(m.at)-e.getX())<18*d){Toast.makeText(c,"M"+m.number+" · "+m.label+" · "+m.dbm+" dBm · "+time(m.at),Toast.LENGTH_LONG).show();return true;}
                for(SignalHistory.Event event:data.events)if(Math.abs(x(event.at)-e.getX())<14*d){Toast.makeText(c,event.label+" · "+time(event.at),Toast.LENGTH_LONG).show();return true;}
                return true;
            }
        });
    }
    public void update(int v,SignalHistory.Snapshot s,long elapsed) {
        value=v;data=s;now=elapsed;wallOffset=System.currentTimeMillis()-elapsed;viewport.update(now,data.earliest(now));
        setContentDescription("Bluetooth-Signal zum Notebook. "+(v< -120?"Keine aktuelle Messung.":v+" dBm.")+" Zeitachse horizontal, Signalstärke vertikal. "+s.samples.size()+" Messungen, "+s.marks.size()+" Merkpunkte. Zeit-Zoom über die Schaltflächen darunter.");invalidate();
    }
    public void zoom(double factor){viewport.zoom(factor,.5,now,data.earliest(now));invalidate();}
    public void follow(){viewport.follow(now);invalidate();}
    private float left(){return 48*d;} private float width(){return Math.max(1,getWidth()-left()-12*d);}
    private float top(){return 82*d;} private float bottom(){return getHeight()-72*d;}
    private float x(long at){return left()+(float)((at-(viewport.end-viewport.span))/viewport.span)*width();}
    private float y(int dbm){return top()+Math.max(0,Math.min(1,-dbm/120f))*(bottom()-top());}
    private String time(long at){return clock.format(new Date(at+wallOffset));}
    private void label(Canvas c,String text,float x,float y,int color,float size){paint.setColor(color);paint.setTextSize(size*d);paint.setStyle(Paint.Style.FILL);c.drawText(text,x,y,paint);}
    @Override public boolean onTouchEvent(MotionEvent e){
        if(e.getActionMasked()==MotionEvent.ACTION_DOWN){downX=e.getX();downY=e.getY();horizontal=false;}
        if(e.getPointerCount()>1||(e.getActionMasked()==MotionEvent.ACTION_MOVE&&Math.abs(e.getX()-downX)>8*d&&Math.abs(e.getX()-downX)>Math.abs(e.getY()-downY))){horizontal=true;getParent().requestDisallowInterceptTouchEvent(true);}
        scale.onTouchEvent(e);gestures.onTouchEvent(e);
        if(e.getActionMasked()==MotionEvent.ACTION_UP||e.getActionMasked()==MotionEvent.ACTION_CANCEL){horizontal=false;getParent().requestDisallowInterceptTouchEvent(false);}return true;
    }
    @Override public boolean performClick(){super.performClick();return true;}
    @Override protected void onDraw(Canvas c){
        super.onDraw(c);paint.setColor(Color.rgb(218,230,225));c.drawRoundRect(0,4*d,getWidth(),20*d,8*d,8*d,paint);
        if(value>= -120){paint.setColor(green);c.drawRoundRect(0,4*d,getWidth()*Math.max(0,Math.min(1,(value+100)/55f)),20*d,8*d,8*d,paint);}
        label(c,value< -120?"Keine aktuelle Bluetooth-Messung":value+" dBm · Bluetooth zum Notebook",0,42*d,ink,13);
        label(c,"Signalstärke (dBm)",0,65*d,ink,11);
        String range=(viewport.live?"Live · ":"Verlauf · ")+(viewport.span<60000?Math.round(viewport.span/1000)+" s":String.format(Locale.GERMAN,"%.1f min",viewport.span/60000));
        paint.setTextSize(11*d);label(c,range,getWidth()-paint.measureText(range),65*d,ink,11);
        for(int tick=-120;tick<=0;tick+=20){float yy=y(tick);paint.setColor(Color.rgb(219,230,225));paint.setStrokeWidth(d);c.drawLine(left(),yy,left()+width(),yy,paint);label(c,""+tick,4*d,yy+4*d,ink,10);}
        c.save();c.clipRect(left(),top(),left()+width(),bottom());
        for(int i=0;i<data.events.size();i++){
            SignalHistory.Event e=data.events.get(i);float xx=x(e.at);
            if(!e.connected){long to=i+1<data.events.size()?data.events.get(i+1).at:now;paint.setColor(Color.argb(28,183,65,55));c.drawRect(Math.max(left(),xx),top(),Math.min(left()+width(),x(to)),bottom(),paint);}
            paint.setColor(e.connected?green:red);paint.setStrokeWidth(d);c.drawLine(xx,top(),xx,bottom(),paint);label(c,e.connected?"●":"×",xx+3*d,top()+13*d,e.connected?green:red,12);
        }
        SignalHistory.Sample prev=null;paint.setStrokeWidth(2*d);
        for(SignalHistory.Sample s:data.samples){
            paint.setColor(green);if(prev!=null&&data.joins(prev,s))c.drawLine(x(prev.at),y(prev.dbm),x(s.at),y(s.dbm),paint);
            if(x(s.at)>=left()-3*d&&x(s.at)<=left()+width()+3*d)c.drawCircle(x(s.at),y(s.dbm),2*d,paint);prev=s;
        }
        int row=0;float lastLabel=-999;
        for(SignalHistory.Mark m:data.marks){float xx=x(m.at);paint.setColor(purple);paint.setStrokeWidth(d);c.drawLine(xx,top(),xx,bottom(),paint);c.drawCircle(xx,y(m.dbm),5*d,paint);if(xx-lastLabel<32*d)row=(row+1)%3;else row=0;label(c,"M"+m.number,xx+3*d,top()+(30+row*15)*d,purple,11);lastLabel=xx;}
        c.restore();
        for(int i=0;i<3;i++){long t=(long)(viewport.end-viewport.span+viewport.span*i/2);String label=time(t);paint.setTextSize(10*d);float xx=left()+width()*i/2;xx-=i==0?0:i==2?paint.measureText(label):paint.measureText(label)/2;label(c,label,xx,bottom()+19*d,ink,10);}
        label(c,"Zeit (Uhrzeit)",left(),bottom()+36*d,ink,10);
        label(c,"× Abbruch / Ende   ● wieder verbunden",0,getHeight()-17*d,red,10);
        label(c,"M Merkpunkt · Lücke = keine Signalmessung",0,getHeight()-2*d,purple,10);
        if(data.samples.isEmpty())label(c,"Noch keine Signalwerte",left()+8*d,top()+80*d,ink,12);
    }
}
