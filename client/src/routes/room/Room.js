// client/src/routes/room/Room.js

import { useEffect, useState } from "react";
import AceEditor from "react-ace";
import { Toaster, toast } from 'react-hot-toast';
import { useNavigate, useParams, useLocation } from "react-router-dom";
import { generateColor } from "../../utils";
import './Room.css'
import axios from 'axios';
import Chat from "../../components/Chat";

// Import Ace editor modes and themes
import "ace-builds/src-noconflict/mode-javascript";
import "ace-builds/src-noconflict/mode-typescript";
import "ace-builds/src-noconflict/mode-python";
import "ace-builds/src-noconflict/mode-java";
import "ace-builds/src-noconflict/mode-yaml";
import "ace-builds/src-noconflict/mode-golang";
import "ace-builds/src-noconflict/mode-c_cpp";
import "ace-builds/src-noconflict/mode-html";
import "ace-builds/src-noconflict/mode-css";

import "ace-builds/src-noconflict/keybinding-emacs";
import "ace-builds/src-noconflict/keybinding-vim";

import "ace-builds/src-noconflict/theme-monokai";
import "ace-builds/src-noconflict/ext-language_tools";
import "ace-builds/src-noconflict/ext-searchbox";

export default function Room({ socket }) {
  const navigate = useNavigate();
  const { roomId } = useParams();
  const location = useLocation();
  const [fetchedUsers, setFetchedUsers] = useState([]);
  const [fetchedCode, setFetchedCode] = useState("");
  const [language, setLanguage] = useState("javascript");
  const [codeKeybinding, setCodeKeybinding] = useState(undefined);
  const [output, setOutput] = useState("");
  const [isRunning, setIsRunning] = useState(false);
  const [isChatVisible, setIsChatVisible] = useState(false);
  const [typingUsers, setTypingUsers] = useState([]);

  const languagesAvailable = ["javascript", "java", "c_cpp", "python", "typescript", "golang", "yaml", "html"];
  const codeKeybindingsAvailable = ["default", "emacs", "vim"];
  
  const username = location.state?.username;

  function onChange(newValue) {
    setFetchedCode(newValue);
    socket.emit("update code", { roomId, code: newValue });
    socket.emit("syncing the code", { roomId });
    if (username) {
      socket.emit("typing", { roomId, username });
    }
  }
  
  function handleLanguageChange(e) {
    setLanguage(e.target.value);
    socket.emit("update language", { roomId, languageUsed: e.target.value });
    socket.emit("syncing the language", { roomId });
  }

  function handleCodeKeybindingChange(e) {
    setCodeKeybinding(e.target.value === "default" ? undefined : e.target.value);
  }

  function handleLeave() {
    socket.disconnect();
    !socket.connected && navigate('/', { replace: true, state: {} });
  }

  function copyToClipboard(text) {
    try {
      navigator.clipboard.writeText(text);
      toast.success('Room ID copied');
    } catch (exp) {
      console.error(exp);
    }
  }

  const handleRunCode = async () => {
    setIsRunning(true);
    try {
      // --- THIS IS THE FIX ---
      // Changed the URL to the full server address
      const response = await axios.post('http://localhost:5001/execute', {
        language,
        code: fetchedCode
      });
      // --- END OF THE FIX ---

      const { stdout, stderr, compile_output, message, status } = response.data;

      if (status.id === 3) { // Accepted
        setOutput(atob(stdout || ''));
      } else if (status.id === 6) { // Compilation Error
        setOutput(atob(compile_output || ''));
      } else if (status.id === 5) { // Time Limit Exceeded
        setOutput("Time Limit Exceeded");
      } else {
        setOutput(atob(stderr || '') || atob(message || ''));
      }
    } catch (error) {
      toast.error("Something went wrong with code execution.");
    } finally {
      setIsRunning(false);
    }
  };

  useEffect(() => {
    if (!socket) return;

    socket.on("updating client list", ({ userslist }) => {
      setFetchedUsers(userslist);
    });

    socket.on("on language change", ({ languageUsed }) => {
      setLanguage(languageUsed);
    });

    socket.on("on code change", ({ code }) => {
      setFetchedCode(code);
    });

    socket.on("new member joined", ({ username }) => {
      toast.success(`${username} joined`);
    });

    socket.on("member left", ({ username }) => {
      toast.error(`${username} left`);
    });

    const handlePopState = (e) => {
      const eventStateObj = e.state;
      if (!eventStateObj?.usr?.username) {
        socket.disconnect();
      }
    };

    window.addEventListener("popstate", handlePopState);

    return () => {
      window.removeEventListener("popstate", handlePopState);
      socket.off("updating client list");
      socket.off("on language change");
      socket.off("on code change");
      socket.off("new member joined");
      socket.off("member left");
    };
  }, [socket, navigate]);

  return (
    <div className="room">
      <div className="roomSidebar">
        <div className="roomSidebarUsersWrapper">
          <div className="languageFieldWrapper">
            <select className="languageField" name="language" id="language" value={language} onChange={handleLanguageChange}>
              {languagesAvailable.map(eachLanguage => (
                <option key={eachLanguage} value={eachLanguage}>{eachLanguage}</option>
              ))}
            </select>
          </div>
          <div className="languageFieldWrapper">
            <select className="languageField" name="codeKeybinding" id="codeKeybinding" value={codeKeybinding} onChange={handleCodeKeybindingChange}>
              {codeKeybindingsAvailable.map(eachKeybinding => (
                <option key={eachKeybinding} value={eachKeybinding}>{eachKeybinding}</option>
              ))}
            </select>
          </div>
          <p>Connected Users:</p>
          <div className="roomSidebarUsers">
            {fetchedUsers.map((each) => (
              <div key={each} className="roomSidebarUsersEach">
                <div className="roomSidebarUsersEachAvatar" style={{ backgroundColor: `${generateColor(each)}` }}>{each.slice(0, 2).toUpperCase()}</div>
                <div className="roomSidebarUsersEachName">{each}</div>
                {typingUsers.includes(each) && <span className="typing-indicator">...</span>}
              </div>
            ))}
          </div>
        </div>
        <button className="roomSidebarCopyBtn" onClick={handleRunCode} disabled={isRunning}>
          {isRunning ? 'Running...' : 'Run Code'}
        </button>
        <button className="roomSidebarCopyBtn" onClick={() => { copyToClipboard(roomId) }}>Copy Room id</button>
        <button className="roomSidebarBtn" onClick={() => setIsChatVisible(!isChatVisible)}>
          {isChatVisible ? "Hide Chat" : "Show Chat"}
        </button>
        <button className="roomSidebarBtn" onClick={handleLeave}>Leave</button>
      </div>
      <div className="editor-container">
        <AceEditor
          placeholder="Write your code here."
          className="roomCodeEditor"
          mode={language}
          keyboardHandler={codeKeybinding}
          theme="monokai"
          name="collabEditor"
          width="auto"
          height="auto"
          value={fetchedCode}
          onChange={onChange}
          fontSize={15}
          showPrintMargin={true}
          showGutter={true}
          highlightActiveLine={true}
          enableLiveAutocompletion={true}
          enableBasicAutocompletion={false}
          enableSnippets={false}
          wrapEnabled={true}
          tabSize={2}
          editorProps={{
            $blockScrolling: true
          }}
        />
        <div className="output-panel">
          <h3>Output:</h3>
          <pre>{output}</pre>
        </div>
      </div>
      {isChatVisible && (
        <Chat socket={socket} username={username} roomId={roomId} />
      )}
      <Toaster />
    </div>
  )
}