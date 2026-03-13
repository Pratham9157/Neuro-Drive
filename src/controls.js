class Controls{
    constructor(type){
        this.forward=false;
        this.left=false;
        this.right=false;
        this.reverse=false;

        switch(type){
            case "KEYS":
            case "PLAYER":
                this.#addKeyboardListeners();
                break;
            case "DUMMY":
                this.forward=true;
                break;
            case "NONE":
            default:
                break;
        }
    }

    #addKeyboardListeners(){
        document.addEventListener("keydown",(event)=>{
            // Ignore key presses when focus is on inputs etc.
            if (event.target && event.target.tagName === "INPUT") return;
            switch(event.key){
                case "ArrowLeft":  case "a": case "A": this.left    = true;  break;
                case "ArrowRight": case "d": case "D": this.right   = true;  break;
                case "ArrowUp":    case "w": case "W": this.forward = true;  break;
                case "ArrowDown":  case "s": case "S": this.reverse = true;  break;
            }
        });
        document.addEventListener("keyup",(event)=>{
            if (event.target && event.target.tagName === "INPUT") return;
            switch(event.key){
                case "ArrowLeft":  case "a": case "A": this.left    = false; break;
                case "ArrowRight": case "d": case "D": this.right   = false; break;
                case "ArrowUp":    case "w": case "W": this.forward = false; break;
                case "ArrowDown":  case "s": case "S": this.reverse = false; break;
            }
        });
    }
}