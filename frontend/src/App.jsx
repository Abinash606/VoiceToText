import { useState, useRef } from 'react';
import { Mic, Square, Upload, Loader2 } from 'lucide-react';

function App() {
  const [isRecording, setIsRecording] = useState(false);
  const [transcription, setTranscription] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [audioURL, setAudioURL] = useState('');

  const mediaRecorderRef = useRef(null);
  const audioChunksRef = useRef([]);
  const fileInputRef = useRef(null);

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });

      const options = { mimeType: 'audio/webm' };
      mediaRecorderRef.current = new MediaRecorder(stream, options);
      audioChunksRef.current = [];

      mediaRecorderRef.current.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      mediaRecorderRef.current.onstop = async () => {
        const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        console.log('Audio blob size:', audioBlob.size);

        const url = URL.createObjectURL(audioBlob);
        setAudioURL(url);

        try {
          const wavBlob = await convertToWav(audioBlob);
          console.log('WAV blob size:', wavBlob.size);
          await sendAudioToAPI(wavBlob);
        } catch (err) {
          console.error('Conversion error:', err);
          setError('Failed to convert audio. Please try again.');
        }

        stream.getTracks().forEach(track => track.stop());
      };

      mediaRecorderRef.current.start();
      setIsRecording(true);
      setError('');
    } catch (err) {
      setError('Microphone access denied. Please allow microphone access.');
      console.error('Error accessing microphone:', err);
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
    }
  };

  const sendAudioToAPI = async (audioBlob) => {
    setIsLoading(true);
    setError('');

    console.log('Sending audio blob, size:', audioBlob.size);

    const formData = new FormData();
    formData.append('audio', audioBlob, 'recording.wav');

    try {
      const response = await fetch('http://localhost:8000/api/transcribe/', {
        method: 'POST',
        body: formData,
      });

      const data = await response.json();
      console.log('Response:', data);

      if (!response.ok) {
        throw new Error(data.error || `HTTP error! status: ${response.status}`);
      }

      setTranscription(data.transcription || data.text || JSON.stringify(data));
    } catch (err) {
      setError(`Failed to transcribe: ${err.message}`);
      console.error('Error details:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const handleFileUpload = async (event) => {
    const file = event.target.files[0];
    if (!file) return;

    const url = URL.createObjectURL(file);
    setAudioURL(url);
    await sendAudioToAPI(file);
  };

  const convertToWav = async (blob) => {
    const audioContext = new (window.AudioContext || window.webkitAudioContext)();
    const arrayBuffer = await blob.arrayBuffer();
    const audioBuffer = await audioContext.decodeAudioData(arrayBuffer);

    const offlineContext = new OfflineAudioContext(1, audioBuffer.duration * 16000, 16000);
    const source = offlineContext.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(offlineContext.destination);
    source.start();

    const renderedBuffer = await offlineContext.startRendering();
    const wavBlob = bufferToWave(renderedBuffer, 16000);
    return wavBlob;
  };

  const bufferToWave = (abuffer, sampleRate) => {
    const numOfChan = abuffer.numberOfChannels;
    const length = abuffer.length * numOfChan * 2;
    const buffer = new ArrayBuffer(44 + length);
    const view = new DataView(buffer);
    const channels = [];
    let offset = 0;
    let pos = 0;

    setUint32(0x46464952);
    setUint32(length + 36); 
    setUint32(0x45564157); 
    setUint32(0x20746d66);
    setUint32(16);
    setUint16(1);
    setUint16(numOfChan);
    setUint32(sampleRate);
    setUint32(sampleRate * 2 * numOfChan);
    setUint16(numOfChan * 2);
    setUint16(16);
    setUint32(0x61746164); 
    setUint32(length);

    for (let i = 0; i < abuffer.numberOfChannels; i++)
      channels.push(abuffer.getChannelData(i));

    while (pos < abuffer.length) {
      for (let i = 0; i < numOfChan; i++) {
        let sample = Math.max(-1, Math.min(1, channels[i][pos]));
        sample = sample < 0 ? sample * 0x8000 : sample * 0x7FFF;
        view.setInt16(44 + offset, sample, true);
        offset += 2;
      }
      pos++;
    }

    function setUint16(data) {
      view.setUint16(pos, data, true);
      pos += 2;
    }

    function setUint32(data) {
      view.setUint32(pos, data, true);
      pos += 4;
    }

    return new Blob([buffer], { type: 'audio/wav' });
  };

  const clearTranscription = () => {
    setTranscription('');
    setAudioURL('');
    setError('');
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-purple-600 via-blue-600 to-indigo-700 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl p-8 max-w-2xl w-full">
        <div className="text-center mb-8">
          <h1 className="text-4xl font-bold text-gray-800 mb-2">Voice to Text</h1>
          <p className="text-gray-600">Record or upload audio to transcribe</p>
        </div>

        <div className="flex flex-col items-center gap-4 mb-8">
          {!isRecording ? (
            <button
              onClick={startRecording}
              disabled={isLoading}
              className="bg-red-500 hover:bg-red-600 disabled:bg-gray-400 text-white rounded-full p-6 shadow-lg transition-all transform hover:scale-105 active:scale-95"
            >
              <Mic size={40} />
            </button>
          ) : (
            <button
              onClick={stopRecording}
              className="bg-gray-700 hover:bg-gray-800 text-white rounded-full p-6 shadow-lg transition-all transform hover:scale-105 active:scale-95 animate-pulse"
            >
              <Square size={40} />
            </button>
          )}

          <p className="text-sm font-medium text-gray-700">
            {isRecording ? 'Recording... Click to stop' : 'Click to start recording'}
          </p>

          <div className="w-full border-t border-gray-300 my-4"></div>

          <button
            onClick={() => fileInputRef.current?.click()}
            disabled={isLoading || isRecording}
            className="flex items-center gap-2 bg-blue-500 hover:bg-blue-600 disabled:bg-gray-400 text-white px-6 py-3 rounded-lg shadow transition-all"
          >
            <Upload size={20} />
            Upload Audio File
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="audio/*"
            onChange={handleFileUpload}
            className="hidden"
          />
        </div>

        {isLoading && (
          <div className="flex items-center justify-center gap-2 text-blue-600 mb-4">
            <Loader2 className="animate-spin" size={24} />
            <span className="font-medium">Transcribing...</span>
          </div>
        )}

        {error && (
          <div className="bg-red-100 border border-red-400 text-red-700 px-4 py-3 rounded-lg mb-4">
            {error}
          </div>
        )}

        {audioURL && (
          <div className="mb-4">
            <audio src={audioURL} controls className="w-full rounded-lg" />
          </div>
        )}

        {transcription && (
          <div className="bg-gray-50 border border-gray-200 rounded-lg p-6">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-lg font-semibold text-gray-800">Transcription</h2>
              <button
                onClick={clearTranscription}
                className="text-sm text-blue-600 hover:text-blue-800 font-medium"
              >
                Clear
              </button>
            </div>
            <p className="text-gray-700 whitespace-pre-wrap leading-relaxed">
              {transcription}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

export default App;