package com.chessmind.ai;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.media.projection.MediaProjectionManager;
import android.os.Bundle;

/**
 * Transparent helper that asks Android for one-time screen-capture consent
 * for an authorized training snapshot.
 *
 * The consent result is handed to FloatingStudyService, which captures a
 * single frame and stops the projection immediately. There is no
 * continuous capture, recording, or monitoring of other apps.
 */
public class TrainingCaptureActivity extends Activity {
    private static final int REQUEST_CAPTURE = 4104;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        MediaProjectionManager manager =
                (MediaProjectionManager) getSystemService(Context.MEDIA_PROJECTION_SERVICE);
        if (manager == null) {
            FloatingStudyService.deliverCaptureCancelled();
            finish();
            return;
        }
        try {
            startActivityForResult(manager.createScreenCaptureIntent(), REQUEST_CAPTURE);
        } catch (Exception e) {
            FloatingStudyService.deliverCaptureCancelled();
            finish();
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQUEST_CAPTURE && resultCode == RESULT_OK && data != null) {
            Intent service = new Intent(this, FloatingStudyService.class);
            service.setAction(FloatingStudyService.ACTION_TRAINING_CAPTURE_GRANTED);
            service.putExtra(FloatingStudyService.EXTRA_CAPTURE_RESULT_CODE, resultCode);
            service.putExtra(FloatingStudyService.EXTRA_CAPTURE_DATA, data);
            startService(service);
        } else {
            FloatingStudyService.deliverCaptureCancelled();
        }
        finish();
    }
}
