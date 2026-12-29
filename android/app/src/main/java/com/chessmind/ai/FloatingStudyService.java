package com.chessmind.ai;

import android.annotation.SuppressLint;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.PixelFormat;
import android.graphics.drawable.GradientDrawable;
import android.hardware.display.DisplayManager;
import android.hardware.display.VirtualDisplay;
import android.media.Image;
import android.media.ImageReader;
import android.media.projection.MediaProjection;
import android.media.projection.MediaProjectionManager;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.IBinder;
import android.util.DisplayMetrics;
import android.util.Base64;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.Display;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowManager;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.JavascriptInterface;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.ByteBuffer;
import java.net.URLEncoder;

/**
 * Independent floating study assistant bubble & compact study board window.
 * Studies manual FEN positions, board images the user explicitly picks
 * through the system image picker, and single-frame training snapshots
 * the user deliberately captures after attesting an authorized training
 * session (see TrainingCaptureActivity). Capture is one frame per tap,
 * stopped immediately — never continuous monitoring of other apps.
 */
public class FloatingStudyService extends Service {
    public static final String EXTRA_INITIAL_FEN = "extra_initial_fen";
    static final String ACTION_TRAINING_CAPTURE_GRANTED =
            "com.chessmind.ai.TRAINING_CAPTURE_GRANTED";
    static final String EXTRA_CAPTURE_RESULT_CODE = "capture_result_code";
    static final String EXTRA_CAPTURE_DATA = "capture_data";
    private static final String CHANNEL_ID = "chessmind_floating_study";
    private static final int NOTIFICATION_ID = 4102;
    private static final String STUDY_HOST = "chessmind-study.local";

    public static volatile boolean isRunning = false;
    private static volatile FloatingStudyService instance;

    private WindowManager windowManager;
    private View bubbleView;
    private WindowManager.LayoutParams bubbleParams;
    private LinearLayout panelView;
    private WindowManager.LayoutParams panelParams;
    private WebView studyWebView;
    private boolean panelVisible = false;
    private String pendingFen = "";
    private boolean captureInProgress = false;
    private MediaProjection mediaProjection;
    private VirtualDisplay virtualDisplay;
    private ImageReader imageReader;
    private HandlerThread captureThread;

    @Override
    public void onCreate() {
        super.onCreate();
        isRunning = true;
        instance = this;
        windowManager = (WindowManager) getSystemService(WINDOW_SERVICE);
        startAsForeground();
        createBubble();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && ACTION_TRAINING_CAPTURE_GRANTED.equals(intent.getAction())) {
            int resultCode = intent.getIntExtra(EXTRA_CAPTURE_RESULT_CODE, 0);
            Intent data = intent.getParcelableExtra(EXTRA_CAPTURE_DATA);
            captureSingleTrainingFrame(resultCode, data);
            return START_STICKY;
        }
        if (intent != null && intent.hasExtra(EXTRA_INITIAL_FEN)) {
            String fen = intent.getStringExtra(EXTRA_INITIAL_FEN);
            if (fen != null && !fen.isEmpty()) {
                pendingFen = fen;
                if (panelVisible && studyWebView != null) {
                    loadStudyUrl();
                }
            }
        }
        return START_STICKY;
    }

    private void startAsForeground() {
        startAsForeground(false);
    }

    private void startAsForeground(boolean forMediaProjection) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                    CHANNEL_ID,
                    "Floating Study Assistant",
                    NotificationManager.IMPORTANCE_LOW
            );
            channel.setDescription("Quick-access floating chess study board");
            NotificationManager manager = getSystemService(NotificationManager.class);
            if (manager != null) {
                manager.createNotificationChannel(channel);
            }
        }

        Intent openApp = new Intent(this, MainActivity.class);
        PendingIntent pendingIntent = PendingIntent.getActivity(
                this, 0, openApp,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? new Notification.Builder(this, CHANNEL_ID)
                : new Notification.Builder(this);

        Notification notification = builder
                .setContentTitle("ChessMind Study Bubble")
                .setContentText(forMediaProjection
                        ? "Capturing one training board frame…"
                        : "Tap bubble to open standalone FEN study board")
                .setSmallIcon(R.mipmap.ic_launcher)
                .setContentIntent(pendingIntent)
                .setOngoing(true)
                .build();

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            int type = ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE;
            if (forMediaProjection) {
                type |= ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION;
            }
            startForeground(NOTIFICATION_ID, notification, type);
        } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && forMediaProjection) {
            startForeground(NOTIFICATION_ID, notification,
                    ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION);
        } else {
            startForeground(NOTIFICATION_ID, notification);
        }
    }

    private int dp(int value) {
        return (int) TypedValue.applyDimension(
                TypedValue.COMPLEX_UNIT_DIP, value, getResources().getDisplayMetrics()
        );
    }

    private int overlayType() {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
                : WindowManager.LayoutParams.TYPE_PHONE;
    }

    @SuppressLint("ClickableViewAccessibility")
    private void createBubble() {
        FrameLayout container = new FrameLayout(this);
        int size = dp(56);

        GradientDrawable bg = new GradientDrawable();
        bg.setShape(GradientDrawable.OVAL);
        bg.setColor(Color.parseColor("#0F172A"));
        bg.setStroke(dp(2), Color.parseColor("#10B981"));

        TextView icon = new TextView(this);
        icon.setText("♞");
        icon.setTextSize(TypedValue.COMPLEX_UNIT_SP, 26);
        icon.setTextColor(Color.parseColor("#34D399"));
        icon.setGravity(Gravity.CENTER);
        icon.setBackground(bg);
        icon.setElevation(dp(8));

        container.addView(icon, new FrameLayout.LayoutParams(size, size));
        bubbleView = container;

        bubbleParams = new WindowManager.LayoutParams(
                WindowManager.LayoutParams.WRAP_CONTENT,
                WindowManager.LayoutParams.WRAP_CONTENT,
                overlayType(),
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE,
                PixelFormat.TRANSLUCENT
        );
        bubbleParams.gravity = Gravity.TOP | Gravity.START;
        bubbleParams.x = dp(16);
        bubbleParams.y = dp(180);

        bubbleView.setOnTouchListener(new View.OnTouchListener() {
            private int startX, startY;
            private float touchX, touchY;
            private boolean moved;

            @Override
            public boolean onTouch(View v, MotionEvent event) {
                switch (event.getAction()) {
                    case MotionEvent.ACTION_DOWN:
                        startX = bubbleParams.x;
                        startY = bubbleParams.y;
                        touchX = event.getRawX();
                        touchY = event.getRawY();
                        moved = false;
                        return true;
                    case MotionEvent.ACTION_MOVE:
                        int dx = Math.round(event.getRawX() - touchX);
                        int dy = Math.round(event.getRawY() - touchY);
                        if (Math.abs(dx) > 8 || Math.abs(dy) > 8) moved = true;
                        bubbleParams.x = startX + dx;
                        bubbleParams.y = startY + dy;
                        windowManager.updateViewLayout(bubbleView, bubbleParams);
                        return true;
                    case MotionEvent.ACTION_UP:
                        if (!moved) togglePanel();
                        return true;
                }
                return false;
            }
        });

        windowManager.addView(bubbleView, bubbleParams);
    }

    @SuppressLint({"SetJavaScriptEnabled", "ClickableViewAccessibility"})
    private void createPanel() {
        DisplayMetrics dm = getResources().getDisplayMetrics();
        int width = Math.min(dp(340), (int) (dm.widthPixels * 0.92));
        int height = Math.min(dp(540), (int) (dm.heightPixels * 0.78));

        panelView = new LinearLayout(this);
        panelView.setOrientation(LinearLayout.VERTICAL);

        GradientDrawable cardBg = new GradientDrawable();
        cardBg.setCornerRadius(dp(16));
        cardBg.setColor(Color.parseColor("#0B0F19"));
        cardBg.setStroke(dp(1), Color.parseColor("#334155"));
        panelView.setBackground(cardBg);
        panelView.setClipToOutline(true);

        // Draggable header bar
        LinearLayout header = new LinearLayout(this);
        header.setOrientation(LinearLayout.HORIZONTAL);
        header.setGravity(Gravity.CENTER_VERTICAL);
        header.setBackgroundColor(Color.parseColor("#0F172A"));
        header.setPadding(dp(12), dp(8), dp(8), dp(8));

        TextView title = new TextView(this);
        title.setText("♞ Study Assistant");
        title.setTextColor(Color.parseColor("#F1F5F9"));
        title.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        LinearLayout.LayoutParams titleLp = new LinearLayout.LayoutParams(
                0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f
        );
        header.addView(title, titleLp);

        TextView openBtn = makeHeaderButton("↗");
        openBtn.setOnClickListener(v -> {
            Intent i = new Intent(this, MainActivity.class);
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            startActivity(i);
            hidePanel();
        });
        header.addView(openBtn);

        TextView minBtn = makeHeaderButton("—");
        minBtn.setOnClickListener(v -> hidePanel());
        header.addView(minBtn);

        TextView closeBtn = makeHeaderButton("✕");
        closeBtn.setTextColor(Color.parseColor("#FDA4AF"));
        closeBtn.setOnClickListener(v -> stopSelf());
        header.addView(closeBtn);

        // Allow dragging the floating study window by its header bar
        header.setOnTouchListener(new View.OnTouchListener() {
            private int startX, startY;
            private float touchX, touchY;

            @Override
            public boolean onTouch(View v, MotionEvent event) {
                switch (event.getAction()) {
                    case MotionEvent.ACTION_DOWN:
                        startX = panelParams.x;
                        startY = panelParams.y;
                        touchX = event.getRawX();
                        touchY = event.getRawY();
                        return true;
                    case MotionEvent.ACTION_MOVE:
                        panelParams.x = startX + Math.round(event.getRawX() - touchX);
                        panelParams.y = startY + Math.round(event.getRawY() - touchY);
                        windowManager.updateViewLayout(panelView, panelParams);
                        return true;
                }
                return false;
            }
        });

        panelView.addView(header, new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT
        ));

        // Standalone WebView loading bundled assets/public/index.html?floating=study
        studyWebView = new WebView(this);
        studyWebView.setBackgroundColor(Color.parseColor("#0B0F19"));
        WebSettings settings = studyWebView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        studyWebView.addJavascriptInterface(new ImportBridge(), "ChessMindImport");
        settings.setMediaPlaybackRequiresUserGesture(true);

        studyWebView.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (uri != null && STUDY_HOST.equals(uri.getHost())) {
                    String path = uri.getPath();
                    if (path == null || path.isEmpty() || "/".equals(path)) {
                        path = "/index.html";
                    }
                    String assetPath = "public" + path;
                    try {
                        InputStream is = getAssets().open(assetPath);
                        String mime = guessMimeType(path);
                        return new WebResourceResponse(mime, "UTF-8", is);
                    } catch (IOException ignored) {
                        return null;
                    }
                }
                return null;
            }
        });

        panelView.addView(studyWebView, new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f
        ));

        panelParams = new WindowManager.LayoutParams(
                width,
                height,
                overlayType(),
                WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL
                        | WindowManager.LayoutParams.FLAG_WATCH_OUTSIDE_TOUCH,
                PixelFormat.TRANSLUCENT
        );
        panelParams.gravity = Gravity.TOP | Gravity.START;
        panelParams.x = Math.max(dp(8), (dm.widthPixels - width) / 2);
        panelParams.y = dp(90);
        panelParams.softInputMode = WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE;

        windowManager.addView(panelView, panelParams);
        loadStudyUrl();
        panelVisible = true;
    }

    /**
     * JavaScript bridge for the study WebView. The overlay WebView cannot
     * open a file picker itself, so this launches the system image picker
     * for one user-chosen board screenshot/photo. Nothing is captured.
     */
    public class ImportBridge {
        @JavascriptInterface
        public void openImagePicker() {
            Intent intent = new Intent(FloatingStudyService.this, ImportImageActivity.class);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(intent);
        }

        /**
         * Starts a one-frame training capture. The study panel and bubble
         * hide first so the board underneath is fully visible and ChessMind
         * does not photograph itself; Android then shows its own consent
         * dialog. The WebView only calls this after the user attests an
         * authorized training session.
         */
        @JavascriptInterface
        public void openTrainingCapture() {
            if (captureInProgress) return;
            captureInProgress = true;
            if (studyWebView != null) {
                studyWebView.post(() -> {
                    hidePanel();
                    if (bubbleView != null) bubbleView.setVisibility(View.GONE);
                    Intent intent = new Intent(
                            FloatingStudyService.this, TrainingCaptureActivity.class);
                    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(intent);
                });
            } else {
                captureInProgress = false;
            }
        }
    }

    private void restoreAfterCapture() {
        captureInProgress = false;
        if (bubbleView != null) bubbleView.setVisibility(View.VISIBLE);
        if (panelView != null) {
            panelView.setVisibility(View.VISIBLE);
            panelVisible = true;
        }
    }

    static void deliverCaptureCancelled() {
        FloatingStudyService service = instance;
        if (service == null) return;
        if (service.studyWebView != null) {
            service.studyWebView.post(() -> {
                service.restoreAfterCapture();
                if (service.studyWebView != null) {
                    service.studyWebView.evaluateJavascript(
                            "window.__chessmindImportCancelled && window.__chessmindImportCancelled()",
                            null);
                }
            });
        } else {
            service.restoreAfterCapture();
        }
    }

    /**
     * Captures exactly one frame from the granted projection, delivers it
     * to the study WebView through the same path as an imported image, and
     * stops the projection. No frames are stored or streamed.
     */
    private void captureSingleTrainingFrame(int resultCode, Intent data) {
        try {
            // Android 14+ requires the mediaProjection foreground-service
            // type to be active before the projection is created.
            startAsForeground(true);
            MediaProjectionManager manager = (MediaProjectionManager)
                    getSystemService(MEDIA_PROJECTION_SERVICE);
            if (manager == null || data == null) throw new IllegalStateException("No projection");
            mediaProjection = manager.getMediaProjection(resultCode, data);
            mediaProjection.registerCallback(new MediaProjection.Callback() {
                @Override
                public void onStop() {
                    cleanupCapture();
                }
            }, null);

            DisplayMetrics metrics = getResources().getDisplayMetrics();
            int width = metrics.widthPixels;
            int height = metrics.heightPixels;
            int density = metrics.densityDpi;
            Display display = windowManager.getDefaultDisplay();
            if (display != null) {
                DisplayMetrics real = new DisplayMetrics();
                display.getRealMetrics(real);
                width = real.widthPixels;
                height = real.heightPixels;
                density = real.densityDpi;
            }

            imageReader = ImageReader.newInstance(width, height, PixelFormat.RGBA_8888, 2);
            captureThread = new HandlerThread("chessmind-training-capture");
            captureThread.start();
            Handler handler = new Handler(captureThread.getLooper());
            virtualDisplay = mediaProjection.createVirtualDisplay(
                    "ChessMindTrainingCapture",
                    width, height, density,
                    DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR,
                    imageReader.getSurface(), null, handler);

            // Let the consent dialog and our hidden overlay leave the frame.
            handler.postDelayed(() -> {
                String dataUrl = null;
                try {
                    Image image = imageReader != null ? imageReader.acquireLatestImage() : null;
                    if (image != null) {
                        dataUrl = imageToDataUrl(image);
                        image.close();
                    }
                } catch (Exception ignored) {
                }
                finishCapture(dataUrl);
            }, 650);
        } catch (Exception e) {
            finishCapture(null);
        }
    }

    private String imageToDataUrl(Image image) {
        Image.Plane plane = image.getPlanes()[0];
        ByteBuffer buffer = plane.getBuffer();
        int pixelStride = plane.getPixelStride();
        int rowStride = plane.getRowStride();
        int rowPadding = rowStride - pixelStride * image.getWidth();
        Bitmap bitmap = Bitmap.createBitmap(
                image.getWidth() + rowPadding / pixelStride,
                image.getHeight(),
                Bitmap.Config.ARGB_8888);
        bitmap.copyPixelsFromBuffer(buffer);
        if (rowPadding > 0) {
            bitmap = Bitmap.createBitmap(bitmap, 0, 0, image.getWidth(), image.getHeight());
        }
        int max = Math.max(bitmap.getWidth(), bitmap.getHeight());
        if (max > 1600) {
            float scale = 1600f / max;
            bitmap = Bitmap.createScaledBitmap(
                    bitmap,
                    Math.round(bitmap.getWidth() * scale),
                    Math.round(bitmap.getHeight() * scale),
                    true);
        }
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        bitmap.compress(Bitmap.CompressFormat.JPEG, 88, out);
        return "data:image/jpeg;base64,"
                + Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP);
    }

    private void finishCapture(String dataUrl) {
        cleanupCapture();
        if (mediaProjection != null) {
            try {
                mediaProjection.stop();
            } catch (Exception ignored) {
            }
            mediaProjection = null;
        }
        startAsForeground(false);
        if (studyWebView != null) {
            studyWebView.post(() -> {
                restoreAfterCapture();
                if (dataUrl != null) {
                    deliverImportedImage(dataUrl);
                } else if (studyWebView != null) {
                    studyWebView.evaluateJavascript(
                            "window.__chessmindImportCancelled && window.__chessmindImportCancelled()",
                            null);
                }
            });
        } else {
            restoreAfterCapture();
        }
    }

    private void cleanupCapture() {
        if (virtualDisplay != null) {
            virtualDisplay.release();
            virtualDisplay = null;
        }
        if (imageReader != null) {
            imageReader.close();
            imageReader = null;
        }
        if (captureThread != null) {
            captureThread.quitSafely();
            captureThread = null;
        }
    }

    static void deliverImportedImage(String dataUrl) {
        FloatingStudyService service = instance;
        if (service == null || service.studyWebView == null) return;
        // Base64 data URLs contain no quotes, so direct interpolation is safe.
        String script = "window.__chessmindImportedImage && window.__chessmindImportedImage('"
                + dataUrl + "')";
        service.studyWebView.post(() -> {
            if (service.studyWebView != null) {
                service.studyWebView.evaluateJavascript(script, null);
            }
        });
    }

    static void deliverImportCancelled() {
        FloatingStudyService service = instance;
        if (service == null || service.studyWebView == null) return;
        service.studyWebView.post(() -> {
            if (service.studyWebView != null) {
                service.studyWebView.evaluateJavascript(
                        "window.__chessmindImportCancelled && window.__chessmindImportCancelled()",
                        null);
            }
        });
    }

    private void loadStudyUrl() {
        if (studyWebView == null) return;
        String url = "https://" + STUDY_HOST + "/index.html?floating=study";
        if (pendingFen != null && !pendingFen.isEmpty()) {
            try {
                url += "&fen=" + URLEncoder.encode(pendingFen, "UTF-8");
            } catch (Exception ignored) {
            }
        }
        studyWebView.loadUrl(url);
    }

    private TextView makeHeaderButton(String label) {
        TextView btn = new TextView(this);
        btn.setText(label);
        btn.setTextColor(Color.parseColor("#CBD5E1"));
        btn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
        btn.setGravity(Gravity.CENTER);
        btn.setPadding(dp(10), dp(4), dp(10), dp(4));
        return btn;
    }

    private String guessMimeType(String path) {
        if (path.endsWith(".html")) return "text/html";
        if (path.endsWith(".js") || path.endsWith(".mjs")) return "application/javascript";
        if (path.endsWith(".css")) return "text/css";
        if (path.endsWith(".wasm")) return "application/wasm";
        if (path.endsWith(".svg")) return "image/svg+xml";
        if (path.endsWith(".png")) return "image/png";
        if (path.endsWith(".json")) return "application/json";
        return "application/octet-stream";
    }

    private void togglePanel() {
        if (panelVisible) {
            hidePanel();
        } else if (panelView == null) {
            createPanel();
        } else {
            panelView.setVisibility(View.VISIBLE);
            panelVisible = true;
        }
    }

    private void hidePanel() {
        if (panelView != null) {
            panelView.setVisibility(View.GONE);
            panelVisible = false;
        }
    }

    @Override
    public void onDestroy() {
        super.onDestroy();
        isRunning = false;
        if (instance == this) instance = null;
        cleanupCapture();
        if (mediaProjection != null) {
            try {
                mediaProjection.stop();
            } catch (Exception ignored) {
            }
            mediaProjection = null;
        }
        if (studyWebView != null) {
            studyWebView.destroy();
            studyWebView = null;
        }
        if (panelView != null && windowManager != null) {
            try { windowManager.removeView(panelView); } catch (Exception ignored) {}
            panelView = null;
        }
        if (bubbleView != null && windowManager != null) {
            try { windowManager.removeView(bubbleView); } catch (Exception ignored) {}
            bubbleView = null;
        }
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
