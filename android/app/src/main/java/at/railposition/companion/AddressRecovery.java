package at.railposition.companion;

// Called on the service main thread, only for matching authenticated BLE acknowledgments.
final class AddressRecovery {
    private String pending, last, advertised;
    private long triedAt;
    String offer(String ip,String current,long now,long lastAck){
        advertised=local(ip)?"https://"+ip+":48484":null;
        if(advertised==null||advertised.equals(current)||pending!=null)return null;
        if(lastAck>0&&now-lastAck<6500)return null;
        if(advertised.equals(last)&&now-triedAt<12000)return null;
        triedAt=now;
        last=pending=advertised;
        return pending;
    }
    boolean complete(String target){
        if(!target.equals(pending))return false;
        pending=null;
        return target.equals(advertised);
    }
    static boolean local(String ip){
        if(ip==null||ip.length()>15)return false;
        String[] parts=ip.split("\\.",-1);
        if(parts.length!=4)return false;
        for(String part:parts)if(!part.matches("0|[1-9][0-9]{0,2}")||Integer.parseInt(part)>255)return false;
        int a=Integer.parseInt(parts[0]),b=Integer.parseInt(parts[1]);
        return a==10||a==192&&b==168||a==172&&b>=16&&b<=31;
    }
}
