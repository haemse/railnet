package at.railposition.companion;
import android.content.*;
import android.os.Build;
import org.json.*;
import java.util.UUID;

final class Devices {
    private final SharedPreferences prefs;
    Devices(Context c){prefs=c.getSharedPreferences("pairing",0);}
    String phoneName(){return prefs.getString("phoneName",Build.MODEL.equals("SM-S938B")?"S25 Ultra":Build.MODEL);}
    void phoneName(String n){prefs.edit().putString("phoneName",clean(n,phoneName())).apply();}
    String id(){String s=prefs.getString("deviceId",null);if(s==null){s=UUID.randomUUID().toString();prefs.edit().putString("deviceId",s).apply();}return s;}
    static String clean(String s,String fallback){s=s.replaceAll("[\\p{Cntrl}]", "").trim();return s.isEmpty()?fallback:s.substring(0,Math.min(60,s.length()));}
    JSONArray all(){try{JSONArray a=new JSONArray(prefs.getString("notebooks","[]"));String old=prefs.getString("config",null);if(a.length()==0&&old!=null){JSONObject j=new JSONObject(old);j.put("alias",j.optString("name","Mein MacBook"));a.put(j);save(a);}return a;}catch(Exception e){return new JSONArray();}}
    void save(JSONArray a){prefs.edit().putString("notebooks",a.toString()).apply();}
    void pair(String raw)throws Exception{JSONObject j=new JSONObject(raw);JSONArray a=all();int match=-1;for(int i=0;i<a.length();i++)if(a.getJSONObject(i).getString("pin").equals(j.getString("pin")))match=i;
        j.put("alias",match>=0?a.getJSONObject(match).optString("alias","Mein MacBook"):j.optString("name","Mein MacBook"));
        if(match>=0)a.put(match,j);else {if(a.length()>=20)throw new Exception("Maximal 20 Notebooks");a.put(j);}save(a);prefs.edit().putString("config",j.toString()).apply();}
    // Retain aliases and credentials. Only the currently selected notebook may move.
    boolean rememberAddress(Pairing expected,String url)throws Exception{
        JSONObject current=new JSONObject(prefs.getString("config","{}"));
        if(!expected.pin.equalsIgnoreCase(current.optString("pin"))||!expected.token.equals(current.optString("token")))return false;
        JSONArray list=all();
        for(int i=0;i<list.length();i++){
            JSONObject row=list.getJSONObject(i);
            if(expected.pin.equalsIgnoreCase(row.optString("pin")))row.put("url",url);
        }
        current.put("url",url);
        prefs.edit().putString("config",current.toString()).putString("notebooks",list.toString()).apply();
        expected.verifiedAddress(url);
        return true;
    }
    void rename(int i,String n)throws Exception{JSONArray a=all();JSONObject j=a.getJSONObject(i);j.put("alias",clean(n,j.optString("alias","Notebook")));save(a);if(active(j))prefs.edit().putString("config",j.toString()).apply();}
    boolean active(JSONObject j){try{return new JSONObject(prefs.getString("config","{}")).optString("pin").equals(j.getString("pin"));}catch(Exception e){return false;}}
    void select(int i)throws Exception{prefs.edit().putString("config",all().getJSONObject(i).toString()).apply();}
    String destination(){try{JSONObject j=new JSONObject(prefs.getString("config","{}"));return j.optString("alias",j.optString("name","Mein MacBook"))+" · "+j.getString("url").replace("https://","");}catch(Exception e){return "Noch kein Notebook gekoppelt";}}
}
