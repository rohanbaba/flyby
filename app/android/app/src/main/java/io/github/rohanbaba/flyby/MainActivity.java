package io.github.rohanbaba.flyby;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(VideoSaver.class); // before super, which starts the app
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }
}
