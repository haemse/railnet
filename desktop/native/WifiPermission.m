#import <AppKit/AppKit.h>
#import <CoreLocation/CoreLocation.h>
#import <CoreWLAN/CoreWLAN.h>
#include <node_api.h>
#include <stdlib.h>

// Authorization and scan share the visible RailNet application's identity.
// No GPS updates, BSSID, surrounding SSID lists or network association.
static CLLocationManager *manager;
static void ensureManager(void) { if (!manager) manager = [[CLLocationManager alloc] init]; }
static const char *permission(void) {
    ensureManager();
    if (![CLLocationManager locationServicesEnabled]) return "system-disabled";
    switch (manager.authorizationStatus) {
        case kCLAuthorizationStatusAuthorizedAlways: return "authorized";
        case kCLAuthorizationStatusNotDetermined: return "permission-needed";
        default: return "denied";
    }
}
static napi_value result(napi_env env, const char *status, bool visible, bool connected) {
    napi_value object, value; napi_create_object(env, &object);
    napi_create_string_utf8(env, status, NAPI_AUTO_LENGTH, &value); napi_set_named_property(env, object, "status", value);
    napi_get_boolean(env, visible, &value); napi_set_named_property(env, object, "visible", value);
    napi_get_boolean(env, connected, &value); napi_set_named_property(env, object, "connected", value);
    return object;
}
static napi_value authorize(napi_env env, napi_callback_info info) {
    ensureManager(); [NSApp activateIgnoringOtherApps:YES]; [manager requestWhenInUseAuthorization];
    return result(env, permission(), false, false);
}
static napi_value status(napi_env env, napi_callback_info info) { return result(env, permission(), false, false); }
typedef struct { napi_async_work work; napi_deferred deferred; const char *status; bool visible, connected; } Scan;
static void execute(napi_env env, void *data) {
    Scan *scan=data;
    @autoreleasepool {
        @try {
            CWInterface *wifi=[[CWWiFiClient sharedWiFiClient] interface];
            if (!wifi) { scan->status="unavailable"; return; }
            if (!wifi.powerOn) { scan->status="wifi-off"; return; }
            if ([wifi.ssid isEqualToString:@"OEBB"]) { scan->status="ok"; scan->visible=true; scan->connected=true; return; }
            NSError *error=nil;
            NSSet<CWNetwork *> *networks=[wifi scanForNetworksWithSSID:[@"OEBB" dataUsingEncoding:NSUTF8StringEncoding] error:&error];
            if (error || !networks) { scan->status="error"; return; }
            bool redacted=false;
            for (CWNetwork *network in networks) { if ([network.ssid isEqualToString:@"OEBB"]) scan->visible=true; if (!network.ssid) redacted=true; }
            scan->status=(!scan->visible && redacted)?"redacted":"ok";
        } @catch (NSException *exception) { scan->status="error"; }
    }
}
static void complete(napi_env env, napi_status status, void *data) {
    Scan *scan=data;
    napi_resolve_deferred(env, scan->deferred, result(env,status==napi_ok?scan->status:"error",scan->visible,scan->connected));
    napi_delete_async_work(env,scan->work); free(scan);
}
static napi_value scan(napi_env env, napi_callback_info info) {
    const char *allowed=permission(); napi_value promise;
    if (strcmp(allowed,"authorized")!=0) {
        napi_deferred deferred; napi_create_promise(env,&deferred,&promise);
        napi_resolve_deferred(env,deferred,result(env,allowed,false,false)); return promise;
    }
    Scan *task=calloc(1,sizeof(Scan));task->status="error";
    napi_create_promise(env,&task->deferred,&promise);
    napi_value name;napi_create_string_utf8(env,"RailNet WLAN",NAPI_AUTO_LENGTH,&name);
    napi_create_async_work(env,NULL,name,execute,complete,task,&task->work);
    napi_queue_async_work(env,task->work);return promise;
}
static napi_value connected(napi_env env, napi_callback_info info) {
    napi_value value;
    napi_get_null(env,&value);
    @autoreleasepool {
        CWInterface *wifi=[[CWWiFiClient sharedWiFiClient] interface];
        NSString *ssid=wifi.ssid;
        if(wifi.interfaceName && ssid.length && ![ssid isEqualToString:@"<redacted>"]) {
            napi_create_object(env,&value);
            napi_value name,iface;
            napi_create_string_utf8(env,ssid.UTF8String,NAPI_AUTO_LENGTH,&name);
            napi_create_string_utf8(env,wifi.interfaceName.UTF8String,NAPI_AUTO_LENGTH,&iface);
            napi_set_named_property(env,value,"name",name);
            napi_set_named_property(env,value,"interface",iface);
        }
    }
    return value;
}
static napi_value init(napi_env env, napi_value exports) {
    napi_property_descriptor properties[]={
        {"connected",NULL,connected,NULL,NULL,NULL,napi_default,NULL},
        {"authorize",NULL,authorize,NULL,NULL,NULL,napi_default,NULL},
        {"status",NULL,status,NULL,NULL,NULL,napi_default,NULL},
        {"scan",NULL,scan,NULL,NULL,NULL,napi_default,NULL}
    };
    napi_define_properties(env,exports,4,properties);return exports;
}
NAPI_MODULE(NODE_GYP_MODULE_NAME, init)
