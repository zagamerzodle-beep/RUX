
// ===================================
// RUX - GAME ENGINE
// ===================================

const SIZE = 9;
let portal = {
    row: 4,
    col: Math.floor(Math.random() * SIZE)
};
let isAnimating = false;
let portalPending = false;
// MULTIPLAYER
let peer = null;
let connection = null;
let isHost = false;
let isOnline = false;
let processingRemoteMove = false;
// PLAYER ACTION MODE
let actionMode = "move";

let game = {
    turn: 1,

    walls: {
        // Between rows: 8 × 9 possible wall positions
        horizontal: Array.from(
            { length: SIZE - 1 },
            () => Array(SIZE).fill(0)
        ),

        // Between columns: 9 × 8 possible wall positions
        vertical: Array.from(
            { length: SIZE },
            () => Array(SIZE - 1).fill(0)
        )
    },

    p1: {
        row: 8,
        col: 4,
        checks: 0,
        privileges: false,
        shield: false
    },

    p2: {
        row: 0,
        col: 4,
        checks: 0,
        privileges: false,
        shield: false
    },

    lifeSquares: {
        topLeft: 2,
        bottomRight: 2
    },

    gameOver: false,
    message: ""
};

const board = document.getElementById("board");
const moveModeButton =
    document.getElementById("move-mode-button");

const wallModeButton =
    document.getElementById("wall-mode-button");

moveModeButton.addEventListener("click", () => {
    actionMode = "move";
    moveModeButton.classList.add("active");
    wallModeButton.classList.remove("active");
});

wallModeButton.addEventListener("click", () => {
    actionMode = "wall";
    wallModeButton.classList.add("active");
    moveModeButton.classList.remove("active");
});
// ===================================
// PLAYER FUNCTIONS
// ===================================

function getCurrentPlayer() {
    return game.turn === 1 ? game.p1 : game.p2;
}

function getOpponent() {
    return game.turn === 1 ? game.p2 : game.p1;
}

function isOccupied(row, col) {
    return (
        (game.p1.row === row && game.p1.col === col) ||
        (game.p2.row === row && game.p2.col === col)
    );
}


function isOpponentSquare(row, col) {
    const opponent = getOpponent();
    return opponent.row === row && opponent.col === col;
}

// ===================================
// WALL SYSTEM
// ===================================

function placeWall(type, row, col) {
    if (game.gameOver || isAnimating || portalPending) return;
    if (actionMode !== "wall" && !processingRemoteMove) return;

    // GUEST REQUESTS HOST TO PLACE WALL
    if (isOnline && !isHost && !processingRemoteMove) {
        if (game.turn !== 2 || !connection) return;

        connection.send({
            type: "wall",
            wallType: type,
            row: row,
            col: col
        });

        return;
    }

    if (isOnline && isHost && game.turn === 2 &&
        !processingRemoteMove) return;

    const player = game.turn;

    if (type === "horizontal") {
        if (row < 0 || row >= SIZE - 1 ||
            col < 0 || col >= SIZE) return;

        if (game.walls.horizontal[row][col] !== 0) return;

        game.walls.horizontal[row][col] = player;
    } 
    else if (type === "vertical") {
        if (row < 0 || row >= SIZE ||
            col < 0 || col >= SIZE - 1) return;

        if (game.walls.vertical[row][col] !== 0) return;

        game.walls.vertical[row][col] = player;
    } 
    else {
        return;
    }

   game.message = `Player ${player} built a wall!`;

// CHECK FOR ENCLOSURE
const enclosureTriggered = checkForEnclosure(player);

actionMode = "move";
moveModeButton.classList.add("active");
wallModeButton.classList.remove("active");

// SWITCH TURN UNLESS THE GAME ENDED
if (!game.gameOver) {
    game.turn = game.turn === 1 ? 2 : 1;
}

renderBoard();
sendGameState();
}
    // ===================================
// ENCLOSURE SYSTEM
// ===================================


function checkForEnclosure(attacker) {

    const opponent = attacker === 1 ? game.p2 : game.p1;
    console.log("ENCLOSURE CHECK:", attacker);
console.log("Opponent position:", opponent.row, opponent.col);
console.log("Walls:", game.walls); 
console.log("WALL DATA:", JSON.stringify(game.walls));
    // Check every possible rectangle
    for (let top = 1; top <= opponent.row; top++) {
    for (let bottom = opponent.row; bottom < SIZE - 1; bottom++) {
        for (let left = 1; left <= opponent.col; left++) {
            for (let right = opponent.col; right < SIZE - 1; right++) {

                    let enclosed = true;

                    // TOP EDGE
                    for (let col = left; col <= right; col++) {
                        if (game.walls.horizontal[top - 1][col] !== attacker) {
                            enclosed = false;
                            break;
                        }
                    }

                    if (!enclosed) continue;

                    // BOTTOM EDGE
                    for (let col = left; col <= right; col++) {
                        if (game.walls.horizontal[bottom][col] !== attacker) {
                            enclosed = false;
                            break;
                        }
                    }

                    if (!enclosed) continue;

                    // LEFT EDGE
                    for (let row = top; row <= bottom; row++) {
                        if (game.walls.vertical[row][left - 1] !== attacker) {
                            enclosed = false;
                            break;
                        }
                    }

                    if (!enclosed) continue;

                    // RIGHT EDGE
                    for (let row = top; row <= bottom; row++) {
                        if (game.walls.vertical[row][right] !== attacker) {
                            enclosed = false;
                            break;
                        }
                    }

                    if (!enclosed) continue;

                    // REMOVE ENCLOSURE WALLS
                    for (let col = left; col <= right; col++) {
                        game.walls.horizontal[top - 1][col] = 0;
                        game.walls.horizontal[bottom][col] = 0;
                    }

                    for (let row = top; row <= bottom; row++) {
                        game.walls.vertical[row][left - 1] = 0;
                        game.walls.vertical[row][right] = 0;
                    }

                    // CHECK SHIELD
                    if (opponent.shield) {
                        opponent.shield = false;

                        game.message =
                            `Player ${opponent === game.p1 ? 1 : 2} blocked the enclosure with their shield!`;

                    } else {
                        opponent.row = opponent === game.p1 ? 8 : 0;
                        opponent.col = 4;
                        opponent.privileges = false;

                        const attackerPlayer =
                            attacker === 1 ? game.p1 : game.p2;

                        attackerPlayer.checks++;

                        game.message =
                            `Player ${attacker} enclosed Player ${attacker === 1 ? 2 : 1}!`;

                        if (attackerPlayer.checks >= 3) {
                            game.gameOver = true;
                            game.message = `PLAYER ${attacker} WINS!`;
                        }
                    }

                    return true;
                }
            }
        }
    }

    return false;
}



// ===================================
// LEGAL MOVES
// ===================================
function getPortalDestinations() {
    const moves = [];

    for (let row = 0; row < SIZE; row++) {
        for (let col = 0; col < SIZE; col++) {

            if (row === portal.row && col === portal.col) continue;

            const distance = Math.max(
    Math.abs(row - portal.row),
    Math.abs(col - portal.col)
);

if (distance > 2) continue;

            if (isOccupied(row, col)) continue;

            moves.push({
                row,
                col,
                isCheck: false,
                isPortal: true
            });
        }
    }

    return moves;
}


function getValidMoves() {
    const player = getCurrentPlayer();
    const moves = [];

    if (portalPending) {
        return getPortalDestinations();
    }

    for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {

            if (dr === 0 && dc === 0) continue;

            const row = player.row + dr;
            const col = player.col + dc;

            if (row < 0 || row >= SIZE) continue;
            if (col < 0 || col >= SIZE) continue;

            let blocked = false;

            // HORIZONTAL MOVE
            if (dr === 0 && dc !== 0) {
                const wallCol = dc > 0
                    ? player.col
                    : player.col - 1;

                blocked =
                    game.walls.vertical[player.row][wallCol] !== 0 &&
                    game.walls.vertical[player.row][wallCol] !== game.turn;
            }

            // VERTICAL MOVE
            else if (dc === 0 && dr !== 0) {
                const wallRow = dr > 0
                    ? player.row
                    : player.row - 1;

                blocked =
                    game.walls.horizontal[wallRow][player.col] !== 0 &&
                    game.walls.horizontal[wallRow][player.col] !== game.turn;
            }

            // DIAGONAL MOVE
            else {
                const verticalCol = dc > 0
                    ? player.col
                    : player.col - 1;

                const horizontalRow = dr > 0
                    ? player.row
                    : player.row - 1;

                const horizontalFirstBlocked =
                    (
                        game.walls.vertical[player.row][verticalCol] !== 0 &&
                        game.walls.vertical[player.row][verticalCol] !== game.turn
                    ) ||
                    (
                        game.walls.horizontal[horizontalRow][col] !== 0 &&
                        game.walls.horizontal[horizontalRow][col] !== game.turn
                    );

                const verticalFirstBlocked =
                    (
                        game.walls.horizontal[horizontalRow][player.col] !== 0 &&
                        game.walls.horizontal[horizontalRow][player.col] !== game.turn
                    ) ||
                    (
                        game.walls.vertical[row][verticalCol] !== 0 &&
                        game.walls.vertical[row][verticalCol] !== game.turn
                    );

                blocked = horizontalFirstBlocked && verticalFirstBlocked;
            }

            if (blocked) continue;

            if (isOpponentSquare(row, col)) {
                if (player.privileges) {
                    moves.push({ row, col, isCheck: true });
                }

                continue;
            }

            if (isOccupied(row, col)) continue;

            moves.push({ row, col, isCheck: false });
        }
    }

    return moves;
}

// ===================================
// LIFE SQUARES
// ===================================

function claimLifeSquare(player) {
    let square = null;

    if (player.row === 0 && player.col === 0) {
        square = "topLeft";
    }

    if (player.row === 8 && player.col === 8) {
        square = "bottomRight";
    }

    if (!square) return;

    if (player.shield) return;

    if (game.lifeSquares[square] > 0) {
        player.shield = true;
        game.lifeSquares[square]--;

        game.message = "A revive shield has been collected!";
    }
}

// ===================================
// PLAYER MOVEMENT
// ===================================

function movePlayer(row, col) {
    if (actionMode !== "move") return;
    if (game.gameOver || isAnimating) return;

    const moves = getValidMoves();

    const selectedMove = moves.find(move =>
        move.row === row && move.col === col
    );

    if (!selectedMove) return;

    // MULTIPLAYER TURN CONTROL
    if (isOnline) {

        // Guest sends their move to the host
        if (!isHost) {
            if (game.turn !== 2) return;

            connection.send({
                type: "move",
                row: row,
                col: col
            });

            return;
        }

        // Host cannot move during guest's turn
        if (game.turn === 2 && !processingRemoteMove) {
            return;
        }
    }

    // PORTAL TELEPORT
    if (portalPending) {
        const player = getCurrentPlayer();

        player.row = row;
        player.col = col;

        portalPending = false;

        game.message = "Player teleported!";

        claimLifeSquare(player);

        if (game.turn === 1 && player.row === 0) {
            player.privileges = true;
        }

        if (game.turn === 2 && player.row === 8) {
            player.privileges = true;
        }

        game.turn = game.turn === 1 ? 2 : 1;

        renderBoard();
        sendGameState();
        return;
    }
    const player = getCurrentPlayer();
    const opponent = getOpponent();

    const oldIndex = player.row * SIZE + player.col;
    const newIndex = row * SIZE + col;

    const piece = board.children[oldIndex]?.querySelector(".rux");
    const newCell = board.children[newIndex];
    
    if (!piece || !newCell) return;

    isAnimating = true;
    game.message = "";

    const oldRect = piece.getBoundingClientRect();
    const newRect = newCell.getBoundingClientRect();

    const dx = newRect.left - oldRect.left;
    const dy = newRect.top - oldRect.top;

    const floatingPiece = piece.cloneNode(true);

    floatingPiece.style.position = "fixed";
    floatingPiece.style.left = oldRect.left + "px";
    floatingPiece.style.top = oldRect.top + "px";
    floatingPiece.style.width = oldRect.width + "px";
    floatingPiece.style.height = oldRect.height + "px";
    floatingPiece.style.margin = "0";
    floatingPiece.style.zIndex = "1000";
    floatingPiece.style.pointerEvents = "none";

    document.body.appendChild(floatingPiece);
    piece.style.visibility = "hidden";

    const animation = floatingPiece.animate([
        { transform: "translate(0, 0)" },
        { transform: `translate(${dx}px, ${dy}px)` }
    ], {
        duration: 350,
        easing: "cubic-bezier(0.22, 1, 0.36, 1)",
        fill: "forwards"
    });

    animation.onfinish = () => {
        floatingPiece.remove();

        // CHECK BLOCKED BY SHIELD
        if (selectedMove.isCheck && opponent.shield) {

            opponent.shield = false;

            game.message =
                `Player ${game.turn}'s check was blocked by a shield!`;

        } else {

            // MOVE PLAYER
            player.row = row;
            player.col = col;

            // SUCCESSFUL CHECK
            if (selectedMove.isCheck) {

                player.checks++;

                // Return opponent to starting position
                if (game.turn === 1) {
                    opponent.row = 0;
                    opponent.col = 4;
                } else {
                    opponent.row = 8;
                    opponent.col = 4;
                }

                opponent.privileges = false;

                if (player.checks >= 3) {
                    game.gameOver = true;
                }
            }

            // PORTAL ACTIVATION
if (
    !game.gameOver &&
    player.row === portal.row &&
    player.col === portal.col
) {
    portalPending = true;

    game.message = "PORTAL! Choose your destination!";
} else {

    // COLLECT LIFE SQUARE
    claimLifeSquare(player);

    // UNLOCK CHECK PRIVILEGES
    if (game.turn === 1 && player.row === 0) {
        player.privileges = true;
    }

   if (game.turn === 2 && player.row === 8) {
    player.privileges = true;
}
}

}
// SWITCH TURN
if (!game.gameOver && !portalPending) {
    game.turn = game.turn === 1 ? 2 : 1;
}

        isAnimating = false;
renderBoard();
sendGameState();
    };
}

// ===================================
// DRAW BOARD
// ===================================

function renderBoard() {
    board.innerHTML = "";

    let moves = getValidMoves();

// Hide opponent's possible moves in multiplayer
if (isOnline) {
    if (isHost && game.turn === 2) {
        moves = [];
    }

    if (!isHost && game.turn === 1) {
        moves = [];
    }
}

    for (let row = 0; row < SIZE; row++) {
        for (let col = 0; col < SIZE; col++) {

            const cell = document.createElement("div");
            cell.className = "cell";
// CENTRE PORTAL
if (row === portal.row && col === portal.col) {
    // Keep your existing portal marker code here
    cell.classList.add("portal-square");

    const marker = document.createElement("div");
    marker.className = "portal-marker";
    marker.textContent = "◎";

    cell.appendChild(marker);
}
            // LIFE SQUARES
            const isLifeSquare =
                (row === 0 && col === 0) ||
                (row === 8 && col === 8);

            if (isLifeSquare) {
                cell.classList.add("life-square");

                const marker = document.createElement("div");
                marker.className = "special-marker";
                marker.textContent = "✦";

                cell.appendChild(marker);
            }

            // HIGHLIGHT LEGAL MOVES
            const validMove = moves.find(move =>
                move.row === row && move.col === col
            );

            if (validMove) {
                cell.classList.add("valid");

                if (validMove.isCheck) {
                    cell.classList.add("valid-check");
                }
                if (validMove.isPortal) {
    cell.classList.add("valid-portal");
}
            }

            // PLAYER 1
            if (game.p1.row === row && game.p1.col === col) {
                const piece = document.createElement("div");
                piece.className = "rux blue-piece";
        
                cell.appendChild(piece);
            }

            // PLAYER 2
            if (game.p2.row === row && game.p2.col === col) {
                const piece = document.createElement("div");
                piece.className = "rux red-piece";
                
                cell.appendChild(piece);
            }

            // HORIZONTAL WALL POSITION
if (row < SIZE - 1) {
    const wall = document.createElement("div");
    wall.className = "wall-hit horizontal";

    const owner = game.walls.horizontal[row][col];

    if (owner !== 0) {
        wall.classList.add(`wall-player-${owner}`);
    }

    wall.addEventListener("click", (event) => {
        event.stopPropagation();
        placeWall("horizontal", row, col);
    });

    cell.appendChild(wall);
}

// VERTICAL WALL POSITION
if (col < SIZE - 1) {
    const wall = document.createElement("div");
    wall.className = "wall-hit vertical";

    const owner = game.walls.vertical[row][col];

    if (owner !== 0) {
        wall.classList.add(`wall-player-${owner}`);
    }

    wall.addEventListener("click", (event) => {
        event.stopPropagation();
        placeWall("vertical", row, col);
    });

    cell.appendChild(wall);
}

// NORMAL CELL CLICK
cell.addEventListener("click", () => {
    movePlayer(row, col);
});

            board.appendChild(cell);
        }
    }

    updateInterface();
}

// ===================================
// UPDATE INTERFACE
// ===================================

function updateInterface() {

    document.getElementById("p1-checks").textContent =
        game.p1.checks;

    document.getElementById("p2-checks").textContent =
        game.p2.checks;

    document.getElementById("p1-privileges").textContent =
        game.p1.privileges ? "Unlocked" : "Locked";

    document.getElementById("p2-privileges").textContent =
        game.p2.privileges ? "Unlocked" : "Locked";

    document.getElementById("p1-shield").textContent =
        game.p1.shield ? "Ready" : "No";

    document.getElementById("p2-shield").textContent =
        game.p2.shield ? "Ready" : "No";

    document.getElementById("special-status").textContent =
        `Life Squares: ${game.lifeSquares.topLeft} / 2 and ${game.lifeSquares.bottomRight} / 2 uses remaining`;

    const banner = document.getElementById("turn-banner");

    if (game.gameOver) {
        banner.textContent = `PLAYER ${game.turn} WINS!`;
    } else {
        banner.textContent =
            game.message || `Player ${game.turn}'s turn`;
    }

    document.getElementById("player1-card")
        .classList.toggle("active", game.turn === 1 && !game.gameOver);

    document.getElementById("player2-card")
        .classList.toggle("active", game.turn === 2 && !game.gameOver);
}

// ===================================
// RESTART GAME
// ===================================

function restartGame() {
    if (isAnimating) return;
    if (isOnline && !isHost) return;
portalPending = false;
actionMode = "move";
moveModeButton.classList.add("active");
wallModeButton.classList.remove("active");
portal = {
    row: 4,
    col: Math.floor(Math.random() * SIZE)
};

portalPending = false;
    game = {
        
        turn: 1,
        walls: {
    horizontal: Array.from(
        { length: SIZE - 1 },
        () => Array(SIZE).fill(0)
    ),

    vertical: Array.from(
        { length: SIZE },
        () => Array(SIZE - 1).fill(0)
    )
},

        p1: {
            row: 8,
            col: 4,
            checks: 0,
            privileges: false,
            shield: false
        },

        p2: {
            row: 0,
            col: 4,
            checks: 0,
            privileges: false,
            shield: false
        },

        lifeSquares: {
            topLeft: 2,
            bottomRight: 2
        },

        gameOver: false,
        message: ""
    };

    renderBoard();
    sendGameState();
}

document.getElementById("restart-button")
    .addEventListener("click", restartGame);

function sendGameState() {
    if (!isHost || !isOnline || !connection) return;

    connection.send({
        type: "gameState",
        game: game,
        portal: portal,
        portalPending: portalPending
    });
}

function receiveGameState(data) {
    if (isHost || data.type !== "gameState") return;

    game = data.game;
    portal = data.portal;
    portalPending = data.portalPending;

    actionMode = "move";
    moveModeButton.classList.add("active");
    wallModeButton.classList.remove("active");

    renderBoard();
}


 // ===================================
 // RUX - MULTIPLAYER
 // ===================================

function updateConnectionStatus(message) {
    document.getElementById("connection-status").textContent = message;
}

// SET UP CONNECTION
function setupMultiplayerConnection(conn, hosting) {

    connection = conn;

    connection.on("open", () => {
        isOnline = true;

        if (hosting) {
            updateConnectionStatus("Player 2 connected!");
            sendGameState();
        } else {
            updateConnectionStatus("Connected to Player 1!");
        }
    });

    connection.on("data", (data) => {

        // HOST RECEIVES A MOVE REQUEST
        if (isHost && data.type === "move") {

            if (game.turn !== 2 || isAnimating) return;

            if (
                !Number.isInteger(data.row) ||
                !Number.isInteger(data.col) ||
                data.row < 0 ||
                data.row >= SIZE ||
                data.col < 0 ||
                data.col >= SIZE
            ) return;

            processingRemoteMove = true;

            movePlayer(data.row, data.col);

            processingRemoteMove = false;
        }
// HOST RECEIVES A WALL REQUEST
// HOST RECEIVES A WALL REQUEST
if (isHost && data.type === "wall") {

    if (game.turn !== 2 || isAnimating || portalPending) return;

    if (
        !Number.isInteger(data.row) ||
        !Number.isInteger(data.col) ||
        !["horizontal", "vertical"].includes(data.wallType)
    ) return;

    if (data.wallType === "horizontal") {
        if (
            data.row < 0 || data.row >= SIZE - 1 ||
            data.col < 0 || data.col >= SIZE
        ) return;

        if (game.walls.horizontal[data.row][data.col] !== 0) return;
    }

    if (data.wallType === "vertical") {
        if (
            data.row < 0 || data.row >= SIZE ||
            data.col < 0 || data.col >= SIZE - 1
        ) return;

        if (game.walls.vertical[data.row][data.col] !== 0) return;
    }

    processingRemoteMove = true;
    placeWall(data.wallType, data.row, data.col);
    processingRemoteMove = false;
}
        // GUEST RECEIVES THE UPDATED GAME
        if (!isHost && data.type === "gameState") {
            receiveGameState(data);
        }
    });

    connection.on("close", () => {
        isOnline = false;
        updateConnectionStatus("Player disconnected.");
        connection = null;
    });

    connection.on("error", (error) => {
        updateConnectionStatus("Connection error.");
        console.error(error);
    });
}


// HOST GAME
document.getElementById("host-button").addEventListener("click", () => {

    if (peer) return;

    isHost = true;
    updateConnectionStatus("Creating room...");

    const roomCode = String(
        Math.floor(100000 + Math.random() * 900000)
    );

    peer = new Peer("rux-" + roomCode);

    peer.on("open", () => {
        document.getElementById("room-code").textContent = roomCode;
        document.getElementById("room-code-display").hidden = false;

        updateConnectionStatus("Waiting for Player 2...");
    });

    peer.on("connection", (conn) => {

        if (connection) {
            conn.close();
            return;
        }

        setupMultiplayerConnection(conn, true);
    });

    peer.on("error", (error) => {
        updateConnectionStatus("Connection error: " + error.type);
        console.error(error);
    });
});


// JOIN GAME
document.getElementById("join-button").addEventListener("click", () => {

    if (peer) return;

    const roomCode = document
        .getElementById("room-code-input")
        .value.trim();

    if (!/^\d{6}$/.test(roomCode)) {
        updateConnectionStatus("Enter a valid 6-digit room code.");
        return;
    }

    isHost = false;
    updateConnectionStatus("Connecting to host...");

    peer = new Peer();

    peer.on("open", () => {

        const conn = peer.connect("rux-" + roomCode);

        setupMultiplayerConnection(conn, false);
    });

    peer.on("error", (error) => {
        updateConnectionStatus("Could not join: " + error.type);
        console.error(error);
    });
});

// ===================================
// START GAME
// ===================================

renderBoard();
