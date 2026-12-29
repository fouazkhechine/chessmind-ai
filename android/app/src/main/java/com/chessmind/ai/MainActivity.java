package com.chessmind.ai;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(FloatingStudyPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
