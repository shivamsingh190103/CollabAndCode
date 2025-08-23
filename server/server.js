// server/server.js

const app = require('express')();
const http = require('http');
const { Server } = require('socket.io');
const cors = require("cors");
const axios = require("axios");

// --- START OF FIX ---
// Hardcode the API key directly to bypass any .env file issues.
const JUDGE0_API_KEY = "907b40e0abmsh98d1d929ef9b9f9p1a15dajsn1f684681e40b";
// --- END OF THE FIX ---

app.use(cors());
app.use(require('express').json());

app.post('/execute', async (req, res) => {
    const { language, code } = req.body;

    if (!JUDGE0_API_KEY) {
      console.error("CRITICAL ERROR: Judge0 API Key is not set.");
      return res.status(500).json({ error: 'Server configuration error: Missing API Key.' });
    }

    const options = {
        method: 'POST',
        url: 'https://judge0-ce.p.rapidapi.com/submissions',
        params: { base64_encoded: 'true', fields: '*' },
        headers: {
            'content-type': 'application/json',
            'X-RapidAPI-Host': 'judge0-ce.p.rapidapi.com',
            'X-RapidAPI-Key': JUDGE0_API_KEY
        },
        data: {
            language_id: getLanguageId(language),
            source_code: Buffer.from(code).toString('base64'),
        }
    };

    try {
        const response = await axios.request(options);
        const token = response.data.token;
        const interval = setInterval(async () => {
            try {
              const resultResponse = await axios.get(`https://judge0-ce.p.rapidapi.com/submissions/${token}?base64_encoded=true`, {
                  headers: {
                      'X-RapidAPI-Host': 'judge0-ce.p.rapidapi.com',
                      'X-RapidAPI-Key': JUDGE0_API_KEY
                  }
              });

              if (resultResponse.data.status.id > 2) {
                  clearInterval(interval);
                  res.json(resultResponse.data);
              }
            } catch (getResultError) {
              clearInterval(interval);
              console.error("Error fetching submission result:", getResultError.response ? getResultError.response.data : getResultError.message);
              res.status(500).json({ error: 'Failed to fetch code execution result.' });
            }
        }, 2000);
    } catch (error) {
        console.error("Error creating submission:", error.response ? error.response.data : error.message);
        res.status(500).json({ error: 'Something went wrong with code execution.' });
    }
});

function getLanguageId(language) {
    switch (language) {
        case 'javascript': return 63;
        case 'python': return 71;
        case 'java': return 62;
        case 'c_cpp': return 54;
        case 'typescript': return 74;
        case 'golang': return 60;
        case 'html': return 76;
        default: return 63;
    }
}

const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"]
  }
});

app.get('/', function (req, res) {
  res.send('Hello from the server!')
})

const socketID_to_Users_Map = {}
const roomID_to_Code_Map = {}

async function getUsersinRoom(roomId, io) {
  const socketList = await io.in(roomId).allSockets()
  const userslist = []
  socketList.forEach((each => {
    (each in socketID_to_Users_Map) && userslist.push(socketID_to_Users_Map[each].username)
  }))

  return userslist
}

async function updateUserslistAndCodeMap(io, socket, roomId) {
  if (socketID_to_Users_Map[socket.id]) {
    socket.in(roomId).emit("member left", { username: socketID_to_Users_Map[socket.id].username })
    delete socketID_to_Users_Map[socket.id];
  }

  const userslist = await getUsersinRoom(roomId, io)
  socket.in(roomId).emit("updating client list", { userslist: userslist })

  if (userslist.length === 0) {
    delete roomID_to_Code_Map[roomId];
  }
}

io.on('connection', function (socket) {
  console.log('A user connected', socket.id)

  socket.on("when a user joins", async ({ roomId, username }) => {
    console.log("username: ", username)
    socketID_to_Users_Map[socket.id] = { username }
    socket.join(roomId)

    const userslist = await getUsersinRoom(roomId, io)

    socket.in(roomId).emit("updating client list", { userslist: userslist })
    io.to(socket.id).emit("updating client list", { userslist: userslist })

    if (roomId in roomID_to_Code_Map) {
      io.to(socket.id).emit("on language change", { languageUsed: roomID_to_Code_Map[roomId].languageUsed })
      io.to(socket.id).emit("on code change", { code: roomID_to_Code_Map[roomId].code })
    }

    socket.in(roomId).emit("new member joined", {
      username
    })
  })

  socket.on("update language", ({ roomId, languageUsed }) => {
    if (roomId in roomID_to_Code_Map) {
      roomID_to_Code_Map[roomId]['languageUsed'] = languageUsed
    } else {
      roomID_to_Code_Map[roomId] = { languageUsed }
    }
  })

  socket.on("syncing the language", ({ roomId }) => {
    if (roomId in roomID_to_Code_Map) {
      socket.in(roomId).emit("on language change", { languageUsed: roomID_to_Code_Map[roomId].languageUsed })
    }
  })

  socket.on("update code", ({ roomId, code }) => {
    if (roomId in roomID_to_Code_Map) {
      roomID_to_Code_Map[roomId]['code'] = code
    } else {
      roomID_to_Code_Map[roomId] = { code }
    }
  })

  socket.on("syncing the code", ({ roomId }) => {
    if (roomId in roomID_to_Code_Map) {
      socket.in(roomId).emit("on code change", { code: roomID_to_Code_Map[roomId].code })
    }
  })

  socket.on("send message", ({ roomId, message, username }) => {
    socket.in(roomId).emit("receive message", { message, username });
  });

  socket.on("typing", ({ roomId, username }) => {
    socket.in(roomId).emit("user typing", { username });
  });

  socket.on("leave room", ({ roomId }) => {
    socket.leave(roomId)
    updateUserslistAndCodeMap(io, socket, roomId)
  })

  socket.on("disconnecting", (reason) => {
    socket.rooms.forEach(eachRoom => {
      if (eachRoom in roomID_to_Code_Map) {
        updateUserslistAndCodeMap(io, socket, eachRoom)
      }
    })
  })

  socket.on('disconnect', function () {
    console.log('A user disconnected')
  })
})

const PORT = process.env.PORT || 5001

server.listen(PORT, function () {
  console.log(`listening on port : ${PORT}`)
})