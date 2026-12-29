//var namexyz = "hello";
//console.log(`thi is a new command ${namexyz}`); //formatting  // can also use number  //also in concatination
//also typeof function is defined no brackets required is defined
// use === for generally bcz it compares data type doesnt do automatic onversion
//whereas == does data type conversion if mismatch 

//isplaying variable in dataset
//0 player doesnt exist 1 means not paying 2 means playing
const debug = true;
var isYoutubeReady = false;
var isYoutubeApiLoading = false;
var videoQueue = Array();
var currentlocation = window.location.hash;

//  YOUTUBE
// The iframe API script is only fetched the first time a page with a video
// is actually opened, instead of on every single page load, since most
// visits never touch a project that has a video embedded.
function loadYoutubeApi(){
    if(isYoutubeApiLoading || isYoutubeReady) return;
    isYoutubeApiLoading = true;
    var tag = document.createElement('script');
    tag.src = "https://www.youtube.com/iframe_api";
    var firstScriptTag = document.getElementsByTagName('script')[0];
    firstScriptTag.parentNode.insertBefore(tag, firstScriptTag);
}

// pause the video if back button of browser is pressed
window.addEventListener('popstate', function () {
    // An open gallery owns the next back press. Opening it pushed a history
    // entry, so popping that entry just closes the gallery and leaves the
    // project section exactly where it was, instead of navigating out of it.
    if(lightbox && lightbox.classList.contains('is-open')){
        lightboxHistoryPushed = false;
        hidelightbox();
        return;
    }
    // Redirect to a specific URL or page
    pausevideo(currentlocation)
});


var player = new Array() ;

function loadvideo(location){
    let videos = document.getElementById(location).querySelectorAll(".video"); // check if a video class exists in that section/div
    if(videos && videos.length){
    videos.forEach(function(video){
    if(videoQueue.indexOf(video)<0){
    videoQueue.push(video);
    console.log(`added to video `);
    console.log(videoQueue);
    }
    });

    if(isYoutubeReady)
    {
        onYouTubeIframeAPIReady();
    }else{
        loadYoutubeApi(); // fetch the API only now that a video is actually needed
    }
    }
}

function onYouTubeIframeAPIReady() {
    isYoutubeReady = true;

    // Empty the queue into a local list BEFORE walking it. This used to pop()
    // from videoQueue inside the forEach that was iterating it, so forEach
    // skipped every second entry. That was invisible while no section had more
    // than one video queued at a time; the moment one did, the second player
    // was simply never built.
    var pending = videoQueue.splice(0, videoQueue.length);

    pending.forEach(function(video){
        if(video.id) return;            // this div already owns a player

        // Check for a video id BEFORE claiming a player number. The other way
        // round, a .video div with no data-videoid would take an id out of the
        // sequence without a matching player.push(), and pausevideo() finds a
        // player by parsing that number back out of the id -- so every later
        // lookup would hit the wrong player.
        if(!video.dataset.videoid) return;

        var vars = {
            'rel' : 0,
            'autoplay' : 0,  // because no mute option available
            'start': video.dataset.starttime,
            'end': video.dataset.endtime
        };
        // YouTube refuses to play when origin doesn't match the page it is
        // embedded in. This used to be hardcoded to the github.io domain, which
        // made every video dead on a local dev server. file:// has no usable
        // origin, so the parameter is simply left off there.
        if(location.protocol === 'http:' || location.protocol === 'https:'){
            vars.origin = location.origin;
        }

        video.id = `player${player.length}`;
        player.push(new YT.Player( video.id , {
            // the API defaults to stamping width="640" height="390" on the
            // iframe; '100%' keeps those attributes from disagreeing with the
            // .video-frame box the iframe is stretched into
            width: '100%',
            height: '100%',
            videoId: video.dataset.videoid,
            playerVars: vars
        }));
    });
}



function back()
{
    pausevideo(currentlocation);
    if(window.history.length != 1){
        window.history.back();
    }else{
        window.location.hash = '';
    }
}
function clos()
{
    
    pausevideo(currentlocation);
    location.hash="";
    
}

// LIGHTBOX
// The gallery preview used to be a div appended inside .imagegallery. Because
// #wrapper has a backdrop-filter it acts as the containing block for fixed
// children, so that preview was clipped inside the card and had to be faked
// with a scrollTo. This builds one lightbox on <body> and reuses it for every
// gallery, with prev/next, a caption and keyboard control.
var lightbox = null;
var lightboxImages = [];
var lightboxIndex = 0;
// true while the history entry pushed by an open gallery is still on the stack
var lightboxHistoryPushed = false;

function buildlightbox(){
    if(lightbox) return;

    lightbox = document.createElement('div');
    lightbox.className = 'lightbox';
    lightbox.setAttribute('role', 'dialog');
    lightbox.setAttribute('aria-modal', 'true');
    lightbox.setAttribute('aria-label', 'Image preview');
    lightbox.innerHTML =
        '<button type="button" class="lightbox-close" aria-label="Close preview">&times;</button>' +
        '<button type="button" class="lightbox-nav lightbox-prev" aria-label="Previous image">&#10094;</button>' +
        '<figure class="lightbox-figure"><img alt=""><figcaption></figcaption></figure>' +
        '<button type="button" class="lightbox-nav lightbox-next" aria-label="Next image">&#10095;</button>' +
        '<div class="lightbox-counter"></div>';
    document.body.appendChild(lightbox);

    lightbox.querySelector('.lightbox-close').onclick = destroymodal;
    lightbox.querySelector('.lightbox-prev').onclick = function(){ stepLightbox(-1); };
    lightbox.querySelector('.lightbox-next').onclick = function(){ stepLightbox(1); };

    // clicking the dimmed backdrop closes, clicking the photo itself does not
    lightbox.addEventListener('click', function(event){
        if(event.target === lightbox) destroymodal();
    });

    document.addEventListener('keydown', function(event){
        if(!lightbox.classList.contains('is-open')) return;
        if(event.key === 'Escape') destroymodal();
        if(event.key === 'ArrowLeft') stepLightbox(-1);
        if(event.key === 'ArrowRight') stepLightbox(1);
    });

    // swipe, because the arrows are useless on a phone: sideways moves
    // between images, a decisive pull downwards closes
    var figure = lightbox.querySelector('.lightbox-figure');
    var startX = 0, startY = 0, dx = 0, tracking = false, swiped = false;

    lightbox.addEventListener('touchstart', function(event){
        tracking = event.touches.length === 1;
        swiped = false;
        if(!tracking) return;
        dx = 0;
        startX = event.touches[0].clientX;
        startY = event.touches[0].clientY;
    }, {passive: true});

    lightbox.addEventListener('touchmove', function(event){
        if(!tracking || event.touches.length !== 1) return;
        dx = event.touches[0].clientX - startX;
        if(Math.abs(dx) > 10) swiped = true;
        // the image follows the thumb so the gesture feels connected
        figure.style.transition = 'none';
        figure.style.transform = 'scale(1) translateX(' + (dx * 0.35) + 'px)';
    }, {passive: true});

    function endswipe(event){
        if(!tracking) return;
        tracking = false;
        figure.style.transition = '';
        figure.style.transform = '';
        if(!event.changedTouches || !event.changedTouches.length) return;
        var dy = event.changedTouches[0].clientY - startY;
        if(Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy)){
            stepLightbox(dx < 0 ? 1 : -1);
        }else if(dy > 90 && dy > Math.abs(dx)){
            destroymodal();
        }
    }
    lightbox.addEventListener('touchend', endswipe, {passive: true});
    lightbox.addEventListener('touchcancel', endswipe, {passive: true});

    // a swipe that ends on the backdrop also fires a click, which would
    // otherwise close the lightbox mid-gesture
    lightbox.addEventListener('click', function(event){
        if(swiped){ swiped = false; event.stopPropagation(); }
    }, true);
}

function showLightbox(index){
    let source = lightboxImages[index];
    if(!source) return;
    lightboxIndex = index;

    let single = lightboxImages.length < 2;
    lightbox.querySelector('.lightbox-figure img').src = source.currentSrc || source.src || source.dataset.src;
    lightbox.querySelector('.lightbox-figure figcaption').textContent = source.alt || '';
    lightbox.querySelector('.lightbox-counter').textContent = single ? '' : (index + 1) + ' / ' + lightboxImages.length;
    lightbox.querySelector('.lightbox-prev').hidden = single;
    lightbox.querySelector('.lightbox-next').hidden = single;
}

function stepLightbox(step){
    // wraps around, so the arrows are never dead ends
    showLightbox((lightboxIndex + step + lightboxImages.length) % lightboxImages.length);
}

function createmodal(currentlocation){
    // will check if a particular image is part of gallery class or not
    let gallery = document.getElementById(currentlocation).querySelector(".imagegallery");
    if(!gallery) return;

    buildlightbox();
    let images = Array.from(gallery.querySelectorAll('img'));
    images.forEach(function(image, index){
        image.onclick = function(){
            lightboxImages = images;
            showLightbox(index);
            lightbox.classList.add('is-open');
            document.body.classList.add('lightbox-open');
            lightbox.querySelector('.lightbox-close').focus();
            // Give the gallery its own history entry so the browser's (or the
            // mouse's) back button closes it instead of leaving the project.
            // The URL is unchanged, so this fires no hashchange and the router
            // is left alone.
            if(!lightboxHistoryPushed){
                history.pushState({lightbox: true}, '', location.href);
                lightboxHistoryPushed = true;
            }
        };
    });
}

// the actual hiding, with no history side effects
function hidelightbox()
{
    if(!lightbox) return;
    lightbox.classList.remove('is-open');
    document.body.classList.remove('lightbox-open');
}

// every UI way of closing (the X, Escape, the backdrop, a downward swipe)
function destroymodal()
{
    if(!lightbox) return;
    // Unwind the entry pushed on open rather than hiding directly, so the
    // history stack is left as it was found and a later back press still
    // walks the sections. popstate does the hiding.
    if(lightboxHistoryPushed){
        lightboxHistoryPushed = false;
        history.back();
        return;
    }
    hidelightbox();
}

function pausevideo(location){
    if(location && location !== "#"){
    // On popstate this is called with whatever the last hash was, which may
    // name no article at all -- an invalid hash, or one typed by hand. Without
    // this guard getElementById returns null and going back throws.
    let section = document.getElementById(location);
    let videos = section && section.querySelectorAll(".video"); // check if a video class exists in that section/div
    if(videos)
    {
        videos.forEach(function(video){
            if(video.id)
            {//player exists
                // the id is player<N> and N indexes player[]; guard anyway, so
                // one half-built player can never break pausing the others
                var p = player[video.id.split("r")[1]];
                if(p && p.pauseVideo) p.pauseVideo();
            }
        });

    }
}
}









// 3D MODELS
// <div class="model" data-model="..."> is a placeholder, exactly like .video is
// for YouTube. It ships as a poster image plus a button and costs nothing else:
// three.js and the .glb are only fetched when the button is pressed, so a
// visitor who never asks for 3D never pays for it. The poster <img> carries a
// normal data-src and is loaded by the same deferred-image pass as every other
// image on the site.
//
// Resolved against main.js's own URL rather than the document, so the import
// does not depend on which directory the page happens to be served from.
var MODEL_VIEWER_URL = (function(){
    var s = document.currentScript;
    return s && s.src ? new URL('model.js', s.src).href : 'assets/js/model.js';
})();

function webglAvailable(){
    try{
        var c = document.createElement('canvas');
        return !!(window.WebGLRenderingContext &&
                  (c.getContext('webgl') || c.getContext('experimental-webgl')));
    }catch(e){
        return false;
    }
}

function setupmodels(location){
    var frames = document.getElementById(location).querySelectorAll(".model");
    if(!frames || !frames.length) return;

    frames.forEach(function(frame){
        if(frame.dataset.ready) return;   // only ever wire a placeholder once
        frame.dataset.ready = "1";

        var status = document.createElement('p');
        status.className = 'model-status';

        if(!frame.dataset.model){
            return;
        }
        if(!webglAvailable()){
            // No button at all rather than one that fails: the poster already
            // shows the model, so there is nothing to apologise for.
            status.textContent = 'Your browser has no WebGL, so the still above is all there is.';
            frame.appendChild(status);
            return;
        }

        var button = document.createElement('button');
        button.type = 'button';
        button.className = 'model-start';
        var label = frame.dataset.label || 'View in 3D';
        button.innerHTML = '<i class="fas fa-cube" aria-hidden="true"></i> ' + label;

        // Say so up front on a metered or slow link instead of silently
        // spending the visitor's data.
        var conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
        if(conn && (conn.saveData || conn.effectiveType === '2g' || conn.effectiveType === 'slow-2g')){
            status.textContent = 'Heads up: this is a big download on your connection.';
            status.classList.add('is-warning');
        }

        var tools = document.createElement('div');
        tools.className = 'model-tools';
        tools.hidden = true;
        tools.innerHTML =
            '<button type="button" class="model-tool is-on" data-act="spin">Auto-rotate</button>' +
            '<button type="button" class="model-tool" data-act="reset">Reset view</button>';

        frame.appendChild(button);
        frame.appendChild(status);
        frame.appendChild(tools);

        button.onclick = function(){
            button.disabled = true;
            button.innerHTML = 'Loading\u2026';
            status.classList.remove('is-warning');
            status.textContent = '';

            import(MODEL_VIEWER_URL).then(function(mod){
                return mod.mount(frame, {
                    url: new URL(frame.dataset.model, document.baseURI).href,
                    onProgress: function(event){
                        if(event && event.lengthComputable && event.total){
                            var pct = Math.round(event.loaded / event.total * 100);
                            button.innerHTML = 'Loading\u2026 ' + pct + '%';
                        }
                    }
                });
            }).then(function(viewer){
                frame.classList.add('is-live');
                button.remove();
                tools.hidden = false;

                tools.querySelector('[data-act="reset"]').onclick = viewer.resetView;
                var spin = tools.querySelector('[data-act="spin"]');
                spin.classList.toggle('is-on', viewer.isAutoRotating());
                spin.onclick = function(){
                    var on = !viewer.isAutoRotating();
                    viewer.setAutoRotate(on);
                    spin.classList.toggle('is-on', on);
                };
            }).catch(function(err){
                console.error('3D viewer failed', err);
                button.disabled = false;
                button.innerHTML = 'Retry 3D view';
                status.textContent = 'The model could not be loaded. The still above still shows it.';
                status.classList.add('is-warning');
            });
        };
    });
}

window.onhashchange = checklink;
window.onload = checklink;

function checklink(){
    currentlocation = window.location.hash;
    // console.log(`the location is ${currentlocation}`);


    if( !currentlocation  || currentlocation === '#')
    {
        // document.getElementById("headermain").style.visibility = "visible";
        document.getElementById("headermain").style.animation = "fade-in 0.8s forwards";
        document.getElementById("headermain").style.display = "block";
        console.log("header visible");
        setTimeout(() => {
            window.scrollTo({top: 0, behavior: "smooth"});
        },0.8); // Match this delay to the CSS transition duration

        document.title = document.getElementById("headermain").dataset.title;
        // looking for all divs with class headings and hding them and at end hiding wrapper
        let x = Array.from(document.getElementById("wrapper").querySelectorAll(".sections"));
        x.forEach(function(item ){
        
        if(item.className.indexOf('sections') >= 0)
        {
            
            // document.getElementById(item.id).style.visibility = "hidden";
            document.getElementById(item.id).style.animation = "fade-out 0s forwards";
            document.getElementById(item.id).style.display = "none";
        }
        // document.getElementById("wrapper").style.visibility = "hidden";
        document.getElementById("wrapper").style.animation = "fade-out 0s forwards";
        document.getElementById("wrapper").style.display = "none";


        });
        return;


    }else{
        //if something is added after hash check if its a valid section or not
        currentlocation = currentlocation.substring(1);
        let valid = false;
        let x = Array.from(document.getElementById("wrapper").querySelectorAll(".sections"));
        x.forEach(function(item ){
        
        if(item.className.indexOf('sections') >= 0)
        {
            if(item.id === currentlocation )
            {
                //if the section to be accessed exists show it
                // console.log("valid");
                valid = true;
                //return;
            }else{
                // document.getElementById(item.id).style.visibility = "hidden";
                document.getElementById(item.id).style.animation = "fade-out 0s forwards";
                document.getElementById(item.id).style.display = "none";
                //hide the rest of sections
            }
        }
    });

    // if its valid show it and hide others
    // if invalid do return to mane page
    if(valid){
        let title = document.getElementById(currentlocation).dataset.title;
        if(title){
        document.title = title;
        }else{
            document.title = "Ansh Chawla";
        }
        // document.getElementById("headermain").style.visibility = "hidden";
        // header main is the main page 
        
        document.getElementById("headermain").style.animation = "fade-out 0s forwards";
        document.getElementById("headermain").style.display = "none";
        // document.getElementById(currentlocation).style.visibility = "visible";
        document.getElementById(currentlocation).style.animation = "fade-in 0.8s forwards";
        document.getElementById(currentlocation).style.display = "block";
        // hide directly, never destroymodal(): this runs on every section
        // change, and going through the history-aware close would fire a
        // history.back() that bounces straight out of the section being opened
        hidelightbox();
        lightboxHistoryPushed = false;

        // document.getElementById("wrapper").style.visibility = "visible";
        // wrapper is the secondary window
        document.getElementById("wrapper").style.animation = "fade-in 0.8s forwards";
        document.getElementById("wrapper").style.display = "block";
        loadvideo(currentlocation);

        setTimeout(() => {
            window.scrollTo({top: 0, behavior: "smooth"});
          },0.8); // Match this delay to the CSS transition duration
        
        //unhide then start loading the img
        let images = document.getElementById(currentlocation).querySelectorAll("img");
       

        images.forEach(function(img){
            if(img.dataset.src && img.src !== img.dataset.src){
            img.decoding = "async";
            img.loading = "lazy"; // extra safety net for multi-image galleries
            img.src = img.dataset.src;
            }
        });
        createmodal(currentlocation);
        setupmodels(currentlocation);


    }else{
        //window.location.hash = '';
        window.alert("invalid section or under development");
        if(window.history.length != 1){
            window.history.back(); // previous page exists
        }else{
            window.location.hash = '';
        }
    }
}



}

document.body.addEventListener('click', function (event) {
    // console.log("i am getting executed");
    if (lightbox && lightbox.contains(event.target)) return; // lightbox sits outside #wrapper
    if (document.getElementById("main-body").contains(event.target) && 
        !document.getElementById("wrapper").contains(event.target)) 
    {
        clos();
    }
});






