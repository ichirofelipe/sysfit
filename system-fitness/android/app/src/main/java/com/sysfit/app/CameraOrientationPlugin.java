package com.sysfit.app;

import android.app.Activity;
import android.content.pm.ActivityInfo;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "CameraOrientation")
public class CameraOrientationPlugin extends Plugin {
    private Integer previous;

    @PluginMethod
    public void setWide(PluginCall call) {
        Activity activity = getActivity();
        activity.runOnUiThread(() -> {
            if (call.getBoolean("wide", false)) {
                if (previous == null) previous = activity.getRequestedOrientation();
                activity.setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
            } else if (previous != null) {
                activity.setRequestedOrientation(previous);
                previous = null;
            }
            call.resolve();
        });
    }
}
