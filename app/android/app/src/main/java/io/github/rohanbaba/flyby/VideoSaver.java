package io.github.rohanbaba.flyby;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.net.Uri;
import android.os.Environment;
import android.provider.MediaStore;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;

// Adds a finished video to the phone's gallery, in Movies/Flyby. Adding its
// own files needs no permission on Android 10 and later.
@CapacitorPlugin(name = "VideoSaver")
public class VideoSaver extends Plugin {

    @PluginMethod
    public void save(PluginCall call) {
        String path = call.getString("path");
        File file = path == null ? null : new File(String.valueOf(Uri.parse(path).getPath()));
        if (file == null || !file.isFile() || file.length() == 0) {
            call.reject("The video file is missing.");
            return;
        }
        ContentResolver resolver = getContext().getContentResolver();
        ContentValues values = new ContentValues();
        values.put(MediaStore.Video.Media.DISPLAY_NAME, call.getString("name", file.getName()));
        values.put(MediaStore.Video.Media.MIME_TYPE, "video/mp4");
        values.put(MediaStore.Video.Media.RELATIVE_PATH, Environment.DIRECTORY_MOVIES + "/Flyby");
        values.put(MediaStore.Video.Media.IS_PENDING, 1);
        Uri item = null;
        try {
            item = resolver.insert(MediaStore.Video.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY), values);
            if (item == null) throw new IOException("no gallery entry");
            try (InputStream in = new FileInputStream(file); OutputStream out = resolver.openOutputStream(item)) {
                if (out == null) throw new IOException("no output");
                byte[] buffer = new byte[256 * 1024];
                long copied = 0;
                for (int n; (n = in.read(buffer)) > 0; copied += n) out.write(buffer, 0, n);
                if (copied != file.length()) throw new IOException("incomplete copy");
            }
            ContentValues done = new ContentValues();
            done.put(MediaStore.Video.Media.IS_PENDING, 0);
            resolver.update(item, done, null, null);
            call.resolve();
        } catch (IOException | RuntimeException e) {
            if (item != null) resolver.delete(item, null, null); // no half-written videos
            call.reject("Could not save the video. Is the phone out of space?", e);
        }
    }
}
