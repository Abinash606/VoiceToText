import tempfile
import os
import numpy as np
import whisper
from scipy.io import wavfile
from rest_framework.decorators import api_view
from rest_framework.response import Response
import traceback

model = whisper.load_model("base")

@api_view(['POST'])
def transcribe_audio(request):
    print("=" * 50)
    print("Received transcription request")
    
    audio = request.FILES.get('audio')
    
    if not audio:
        print("ERROR: No audio file in request")
        return Response({"error": "No audio file provided."}, status=400)
    
    print(f"Audio file: {audio.name}")
    print(f"Size: {audio.size} bytes")
    
    temp_path = None
    try:
        with tempfile.NamedTemporaryFile(delete=False, suffix=".wav", mode='wb') as temp:
            for chunk in audio.chunks():
                temp.write(chunk)
            temp_path = temp.name
        
        print(f"Saved to: {temp_path}")
        
        sample_rate, audio_data = wavfile.read(temp_path)
        print(f"Sample rate: {sample_rate}, Shape: {audio_data.shape}, Dtype: {audio_data.dtype}")
        
        if audio_data.dtype == np.int16:
            audio_data = audio_data.astype(np.float32) / 32768.0
        elif audio_data.dtype == np.int32:
            audio_data = audio_data.astype(np.float32) / 2147483648.0
        elif audio_data.dtype == np.uint8:
            audio_data = (audio_data.astype(np.float32) - 128) / 128.0
        
        if len(audio_data.shape) > 1:
            audio_data = audio_data.mean(axis=1)
        
        if sample_rate != 16000:
            print(f"Resampling from {sample_rate}Hz to 16000Hz")
            from scipy import signal
            num_samples = int(len(audio_data) * 16000 / sample_rate)
            audio_data = signal.resample(audio_data, num_samples)
        
        print(f"Processed audio shape: {audio_data.shape}")
        print("Starting transcription...")
        
        result = model.transcribe(audio_data, fp16=False)
        print(f"Transcription: {result['text']}")
        
        return Response({"transcription": result['text']})
    
    except Exception as e:
        print(f"ERROR: {str(e)}")
        print(traceback.format_exc())
        return Response({"error": str(e)}, status=500)
    
    finally:
        if temp_path and os.path.exists(temp_path):
            try:
                os.unlink(temp_path)
            except:
                pass